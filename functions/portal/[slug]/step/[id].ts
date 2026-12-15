/* ──────────────────────────────────────────────────────────────
   PATCH /portal/<slug>/step/<id> — the client ticks off a to-do,
   drags it to another day, or writes the note it asks for.

   The only writable things on Campaign Calendar, and only three of
   them: Status, Date and Client Notes. A client may move one of their
   OWN steps between Not Started, In Progress and Done, give it a
   different day, and, on a step whose master asks for a note, write
   one. Nothing else: not a moment, not one of our steps, not a step we
   have taken out of the plan, and no property beyond those three. The
   write also stamps Last Edited By, which the client does not get to
   choose: it is read off the session, not off the request.

   The note is plain text and is stored as plain text. It goes to
   Client Notes and never to Notes, which is ours and is never sent to
   a client.

   A step that moves takes its Planned pieces with it: the Content
   Pipeline rows linked to it get the step's new day as their Post
   Date. A piece past Planned is never moved from here.

   Offset (days) is deliberately left alone. It is the playbook's
   default position for this step, and dragging one step to a different
   day is an override of that default, not a rewrite of it.

   Three separate checks, all server side, because the id comes from
   whoever is asking:

     1. the page belongs to this slug's client, is not hidden and is a
        step rather than a moment or a playbook template  (Notion),
     2. its Owner is Client, unless one of us is the one asking,
     3. the status asked for, and the status it is in now, are both in
        STEP_CLIENT_STATUSES.

   One status outside those three can be asked for: Skipped, on an open
   step: a client's own, or any step when one of us asks (canSkipStep).
   Only the side that skipped it may take that back (canUnskipStep).
   Its Planned pieces are skipped and put back with it; on a client's
   step, only the ones the client posts.

   Every failure returns the same 404 the rest of the portal uses.
   ────────────────────────────────────────────────────────────── */

import {
  canSetStepStatus, canSetStepDate, canSkipStep, canUnskipStep, canWriteStepNote, cleanStepNote, isIsoDay,
} from '../../../../src/data/portal';
import { portalNotFound } from '../../../../src/server/portal-auth';
import { fetchOwnedStep, patchCalendarPage, whyRefused } from '../../../../src/server/portal-notion';
import { editedBy, stampEdit } from '../../../../src/server/portal-write';
import {
  archiveRow, fetchLinkedPieces, followSteps, restoreWithStep, skipWithStep,
} from '../../../../src/server/pieces';
import { fetchOwnedCard, followFilmSessions } from '../../../../src/server/card-edit';
import {
  beginWrite,
  bustDataCache,
  refuse,
  writeOk,
  type WriteEnv,
} from '../../../../src/server/portal-write-shared';

/** A Notion page id, dashed or not. Anything else never reaches the
 *  API: a path segment is not a safe thing to put in a URL. */
const ID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;

export const onRequestPatch: PagesFunction<WriteEnv> = async ({ request, env, params }) => {
  const id = String(params.id ?? '');
  if (!ID.test(id)) return portalNotFound();

  // Same preamble as a content write: signed cookie, same origin, JSON
  // body, slug, rate limit, client lookup. No content schema, because
  // the only values this endpoint writes are a string checked against
  // a list of three and a date checked against a regular expression.
  const begun = await beginWrite(request, env, params.slug, { schema: false });
  if (!begun.ok) return begun.response;
  const { ctx } = begun;

  const role = ctx.viewer.role;
  // Hide from Client is about what the client sees. One of us may
  // tick, move and edit a hidden step; a client is refused it.
  const step = await fetchOwnedStep(env.NOTION_TOKEN, ctx.record.pageId, id, { admin: role === 'admin' });
  if (!step) {
    return role === 'admin'
      ? refuse(role, await whyRefused(env.NOTION_TOKEN, ctx.record.pageId, id)) : portalNotFound();
  }

  const props: Record<string, unknown> = {};
  let status = step.status;
  let date = step.date;
  let note = step.clientNotes ?? '';

  if ('status' in ctx.body) {
    const wanted = ctx.body.status;
    // The status it is in NOW, read from Notion rather than from the
    // request, is half of what decides whether this move is legal. The
    // role is the other half, the same way it is for the date below:
    // a client may only tick their own steps, and one of us may tick
    // any of them, because HQ's Today list holds both.
    const allowed = wanted === 'Skipped'
      ? step.status === 'Skipped' ? role === 'admin' || step.owner === 'Client' : canSkipStep(step, role)
      : canSetStepStatus(step, wanted, ctx.viewer.role)
        || canUnskipStep(step, wanted, editedBy(ctx.viewer.role));
    if (!allowed) {
      return refuse(role, `This step is ${step.status ?? 'Not Started'} in Notion, and a step in that state cannot be set to ${String(wanted)} from here.`);
    }
    status = wanted as string;
    props.Status = { select: { name: status } };
  }

  if ('date' in ctx.body) {
    const wanted = ctx.body.date;
    if (!isIsoDay(wanted)) return refuse(role, 'That is not a date.', 400);
    // Who may move what is a different question from who may tick
    // what: one of us standing in a client's portal may re-date any
    // step, which is the only place an admin is allowed more.
    if (!canSetStepDate(step, ctx.viewer.role)) {
      return refuse(role, `This step is ${step.status ?? 'Not Started'} in Notion, and a step in that state cannot be moved.`);
    }
    date = wanted;
    props.Date = { date: { start: date } };
  }

  if ('note' in ctx.body) {
    // Who may write it is decided from the row as Notion has it, like
    // the other two. What they wrote is checked on its own: a string,
    // trimmed, and short enough to be stored whole.
    if (!canWriteStepNote(step, ctx.viewer.role)) return portalNotFound();
    const wanted = cleanStepNote(ctx.body.note);
    if (wanted === undefined) return portalNotFound();
    if (wanted !== note) {
      note = wanted;
      props['Client Notes'] = { rich_text: note ? [{ text: { content: note } }] : [] };
    }
  }

  // A request that asked for nothing we write is not a request.
  const asked = 'status' in ctx.body || 'date' in ctx.body || 'note' in ctx.body;
  if (!asked) return portalNotFound();

  // Already there. Nothing is written and nothing is invalidated, which
  // is what a double tap on a phone, or a drop back on the same day,
  // looks like.
  if (status === step.status && date === step.date && !('Client Notes' in props)) {
    return writeOk({ ok: true, id, status, date, note, changed: false });
  }

  // Stamped the same way a content write is: Blueprint when one of us
  // did it on a client's behalf, Client when they did it themselves.
  const saved = await patchCalendarPage(env.NOTION_TOKEN, id, stampEdit(props, ctx.viewer.role));
  if (!saved) return refuse(role, 'Notion did not accept the change. Nothing was written. Try again in a moment.', 502);

  // A step and the piece it delivers are one job seen twice, so the
  // piece's Post Date follows the step to its new day. Only a piece
  // that is still Planned: past that, its date is somebody's decision.
  let pieces = 0;
  if (date !== step.date) {
    try {
      pieces = (await followSteps(env.NOTION_TOKEN, ctx.record.pageId,
        [{ id, date: saved.date }], editedBy(ctx.viewer.role), 6)).moved;
    } catch (err) {
      // The step moved. A piece that did not is put right the next
      // time the step moves, and is not a reason to tell the person
      // dragging that their drag failed.
      console.error('portal: a step moved but its pieces did not follow', id, err);
    }
    // A film session that moved takes the Film By of the pieces it
    // feeds with it, so the session and the piece never disagree.
    if (step.feeds.length) {
      try {
        await followFilmSessions(env.NOTION_TOKEN,
          [{ date: saved.date, feeds: step.feeds }], editedBy(ctx.viewer.role));
      } catch (err) {
        console.error('portal: a film session moved but Film By did not follow', id, err);
      }
    }
  }

  // A skip takes the step's planned pieces with it, and taking it
  // back names the ones to return. The step's own write has landed
  // either way, so a piece that did not follow is logged, not an error.
  let skippedPieces: string[] = [];
  try {
    if (status === 'Skipped' && step.status !== 'Skipped') {
      skippedPieces = await skipWithStep(
        env.NOTION_TOKEN, ctx.record.pageId, { id, owner: step.owner }, editedBy(role));
    } else if (step.status === 'Skipped' && status !== 'Skipped' && Array.isArray(ctx.body.pieces)) {
      const ids = ctx.body.pieces.filter((x): x is string => typeof x === 'string' && ID.test(x)).slice(0, 20);
      await restoreWithStep(
        env.NOTION_TOKEN, ctx.record.pageId, { id, owner: step.owner }, ids, editedBy(role));
    }
  } catch (err) {
    console.error('portal: a skip was saved but its pieces did not follow', id, err);
  }

  await bustDataCache(ctx.slug, env);
  return writeOk({
    ok: true, id, status: saved.status, date: saved.date, note, changed: true, pieces, skippedPieces,
  });
};

/**
 * DELETE: one of us takes back a step we added by hand.
 *
 * Blueprint only, and only a step with Added by Hand ticked: a
 * playbook's step is skipped or undone, never deleted from here. The
 * row is archived, which Notion can restore.
 *
 * A content piece has a Content Pipeline row behind it. That row is
 * only archived when the request says so in as many words; asked
 * without saying, the answer is 409 and the rows' names, so the
 * screen can put the question to a person.
 */
export const onRequestDelete: PagesFunction<WriteEnv> = async ({ request, env, params }) => {
  const id = String(params.id ?? '');
  if (!ID.test(id)) return portalNotFound();
  const begun = await beginWrite(request, env, params.slug, { schema: false });
  if (!begun.ok) return begun.response;
  const { ctx } = begun;
  if (ctx.viewer.role !== 'admin') return portalNotFound();

  const card = await fetchOwnedCard(env.NOTION_TOKEN, ctx.record.pageId, id);
  if (!card || card.kind !== 'Step' || !card.handAdded) return portalNotFound();

  const flat = (v: string) => v.replace(/-/g, '');
  const linked = (await fetchLinkedPieces(env.NOTION_TOKEN, ctx.record.pageId))
    .filter((p) => p.campaign.some((c) => flat(c) === flat(id)));
  const say = ctx.body.pieces;
  if (linked.length && say !== 'archive' && say !== 'keep') {
    return writeOk({ ok: false, error: 'has_pieces', pieces: linked.map((p) => p.title) }, 409);
  }

  if (!await archiveRow(env.NOTION_TOKEN, id, 'a step added by hand')) {
    return writeOk({ ok: false, error: 'write_failed' }, 502);
  }
  let archived = 0;
  if (say === 'archive') {
    for (const p of linked.slice(0, 8)) {
      if (await archiveRow(env.NOTION_TOKEN, p.id, 'the piece of a step added by hand')) archived++;
    }
  }
  await bustDataCache(ctx.slug, env);
  return writeOk({ ok: true, id, pieces: archived, piecesLeft: linked.length - archived });
};

export const onRequest: PagesFunction<WriteEnv> = async ({ request, next }) => {
  if (request.method === 'PATCH' || request.method === 'DELETE') return next();
  return portalNotFound();
};
