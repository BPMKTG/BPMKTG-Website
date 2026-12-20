/* ──────────────────────────────────────────────────────────────
   DELETE /portal/<slug>/moment/<id> — a moment is not happening.

     { preview: true }   what would go and what would stay, in numbers
     {}                  do it
     { more: true }      carry on with one that had more rows than a
                         single request can write

   The moment goes, and with it every step under it that is still
   open and every piece planned for those steps that nobody has
   started. Nothing finished is touched: a step that is Done stays on
   the calendar, and so does a step with a piece that has been filmed,
   edited, approved or posted. Each row that stays gets one line in
   its Notes naming the moment, which is how it can still say
   "Moment deleted" once the moment is gone.

   Rows are archived, which is Notion's trash: one of us can restore
   them there for thirty days. Nothing is erased from here.

   Like a move, it deliberately reaches rows the client cannot see,
   ours and the hidden ones, or the plan in Notion would be left with
   steps counting down to a date that no longer exists. Which rows
   they are is never sent to a client: they get the counts.

   When a client does it, HQ's Today says so until one of us presses
   "Got it". See hq-notices.

   The moment itself is archived last. Until then the request can be
   made again and does only what is left, so one that stops halfway
   is finished by asking again.
   ────────────────────────────────────────────────────────────── */

import { cleanItemTitle, momentDeletedNote, readMomentDeleted } from '../../../../../src/data/portal';
import { appendNote, planMomentDelete } from '../../../../../src/data/pieces';
import { portalNotFound } from '../../../../../src/server/portal-auth';
import { fetchOwnedMoment, whyRefused } from '../../../../../src/server/portal-notion';
import { noteMomentDeleted, type NoticeEnv } from '../../../../../src/server/hq-notices';
import { editedBy } from '../../../../../src/server/portal-write';
import {
  archiveRow, fetchClientCalendar, fetchLinkedPieces, patchRow,
} from '../../../../../src/server/pieces';
import {
  beginWrite, bustDataCache, overLimit, refuse, writeOk, type WriteEnv,
} from '../../../../../src/server/portal-write-shared';

const ID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;

/** Notion writes one request may make. The page asks again for the
 *  rest until nothing is left. */
const WRITES = 30;
/** Deleting is rare. A handful an hour is a season being cleared out;
 *  more is a script. */
const LIMIT = 8;
const WINDOW_SECONDS = 3600;

const flat = (v: unknown) => String(v ?? '').replace(/-/g, '').toLowerCase();

/** Notes of any length, in pieces Notion will take. */
function notesOf(text: string): { rich_text: Array<{ text: { content: string } }> } {
  const parts: Array<{ text: { content: string } }> = [];
  for (let i = 0; i < text.length && parts.length < 20; i += 2000) parts.push({ text: { content: text.slice(i, i + 2000) } });
  return { rich_text: parts };
}

export const onRequestDelete: PagesFunction<WriteEnv> = async ({ request, env, params }) => {
  const id = String(params.id ?? '');
  if (!ID.test(id)) return portalNotFound();
  const begun = await beginWrite(request, env, params.slug, { schema: false });
  if (!begun.ok) return begun.response;
  const { ctx } = begun;
  const role = ctx.viewer.role;
  const preview = ctx.body.preview === true;

  if (!preview && ctx.body.more !== true && await overLimit('md', ctx.slug, LIMIT, WINDOW_SECONDS)) {
    return writeOk({ ok: false, error: 'too_fast', message: 'That is a lot of deleting at once. Give it a while and try again.' });
  }

  // Read again on every call, so nothing is archived without a fresh
  // answer from Notion that it is this client's and is a moment.
  const moment = await fetchOwnedMoment(env.NOTION_TOKEN, ctx.record.pageId, id, { admin: role === 'admin' });
  if (!moment) {
    return role === 'admin'
      ? refuse('admin', await whyRefused(env.NOTION_TOKEN, ctx.record.pageId, id)) : portalNotFound();
  }
  const artist = ctx.record.client.artist;
  const title = cleanItemTitle(moment.title, artist).title || 'Untitled moment';

  const [cal, linked] = await Promise.all([
    fetchClientCalendar(env.NOTION_TOKEN, ctx.record.pageId, artist, { momentId: id }),
    // A gym's deliveries are not pieces and are left out by this read:
    // a delivery already owed for a competition is ours to settle by hand.
    fetchLinkedPieces(env.NOTION_TOKEN, ctx.record.pageId),
  ]);
  const plan = planMomentDelete(id, cal.steps, linked);
  const counts = {
    title,
    steps: plan.steps.length,
    pieces: plan.pieces.length,
    kept: plan.kept.length,
    keptWork: plan.kept.filter((k) => k.why === 'work').length,
    keptPieces: plan.keptPieces.length,
  };

  if (preview) {
    return writeOk({
      ok: true, preview: true, ...counts,
      // Names only for one of us: a client is not shown which hidden
      // rows a moment has under it.
      ...(role === 'admin' ? {
        stepTitles: plan.steps.map((s) => s.title).slice(0, 80),
        keptTitles: plan.kept.map((s) => s.title).slice(0, 40),
      } : {}),
    });
  }

  const by = editedBy(role);
  const stamp = { 'Last Edited By': { select: { name: by } } };
  const today = new Date().toISOString().slice(0, 10);
  const line = momentDeletedNote(today, title);
  let left = WRITES;
  let failed = 0;
  let steps = 0;
  let pieces = 0;

  // What stays is named first: if anything stops partway, nothing is
  // left on a calendar that cannot say what it was part of.
  const toMark = plan.kept.filter((k) => !readMomentDeleted(k.notes));
  for (const k of toMark) {
    if (left <= 0) break;
    left--;
    const ok = await patchRow(env.NOTION_TOKEN, k.id,
      { ...stamp, Notes: notesOf(appendNote(k.notes, line)) }, 'naming a deleted moment on a step that stays');
    if (!ok) failed++;
  }
  const marksLeft = failed ? toMark.length : Math.max(0, toMark.length - WRITES);

  // Pieces before their steps, so a step is never gone while a piece
  // that pointed at it is still on the board.
  if (!failed && !marksLeft) {
    for (const p of plan.pieces) {
      if (left <= 0 || failed) break;
      left--;
      if (await archiveRow(env.NOTION_TOKEN, p.id, 'a planned piece of a deleted moment')) pieces++; else failed++;
    }
  }
  const piecesLeft = plan.pieces.length - pieces;
  if (!failed && !marksLeft && !piecesLeft) {
    for (const s of plan.steps) {
      if (left <= 0 || failed) break;
      left--;
      if (await archiveRow(env.NOTION_TOKEN, s.id, 'an open step of a deleted moment')) steps++; else failed++;
    }
  }
  const stepsLeft = plan.steps.length - steps;

  let done = false;
  if (!failed && !marksLeft && !piecesLeft && !stepsLeft && left > 0) {
    if (await archiveRow(env.NOTION_TOKEN, id, 'a deleted moment')) done = true; else failed++;
  }

  // A client taking a moment off their own calendar is something we
  // should hear about. One of us doing it needs no telling.
  if (role !== 'admin' && (done || steps + pieces > 0)) {
    await noteMomentDeleted(env as NoticeEnv, {
      id, slug: ctx.slug, client: artist, title, date: moment.date,
      steps, pieces, kept: plan.kept.length,
    });
  }

  await bustDataCache(ctx.slug, env);
  if (failed) {
    console.error('portal: deleting a moment stopped partway', flat(id), { steps, pieces, stepsLeft, piecesLeft });
    return writeOk({
      ok: false, error: 'write_failed', ...counts, removedSteps: steps, removedPieces: pieces,
      message: 'Notion stopped answering partway through. Nothing finished was touched. Try again to remove the rest.',
    }, 502);
  }
  return writeOk({
    ok: true, done, ...counts, removedSteps: steps, removedPieces: pieces,
    left: done ? 0 : marksLeft + piecesLeft + stepsLeft + 1,
  });
};

export const onRequest: PagesFunction<WriteEnv> = async ({ request, next }) => {
  if (request.method === 'DELETE') return next();
  return portalNotFound();
};
