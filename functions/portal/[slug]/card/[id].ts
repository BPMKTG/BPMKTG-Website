/* ──────────────────────────────────────────────────────────────
   PATCH /portal/<slug>/card/<id> — one of us edits a calendar card
   from HQ: its title, its Brief, its Notes, and on a film session the
   pieces it feeds.

   Blueprint only. A client's session gets the same 404 as a stranger,
   whatever it asks for: Notes is never theirs to read, and Brief and
   the title are ours to word. Their own field is Client Notes, which
   has its own endpoint and is not touched here.

   Checked on the server, from Notion and never from the request:

     1. the session is an admin's,
     2. the page is a Campaign Calendar row of this slug's client, and
        not a playbook's master row,
     3. every piece named in `feeds` is a Content Pipeline row of the
        same client, and the card is a film session.

   Text is plain text and is stored as plain text, line breaks kept.
   Dates, Status and Owner are not written here.

   A piece newly linked to a film session takes that session's day as
   its Film By.
   ────────────────────────────────────────────────────────────── */

import { feedsDiff, readCardEdit } from '../../../../src/data/card-edit';
import { cleanItemTitle } from '../../../../src/data/portal';
import { portalNotFound } from '../../../../src/server/portal-auth';
import {
  canFeed, cardProperties, fetchOwnedCard, isClientPiece, setFilmBy,
} from '../../../../src/server/card-edit';
import { patchCalendarPage } from '../../../../src/server/portal-notion';
import { stampEdit } from '../../../../src/server/portal-write';
import {
  beginWrite, bustDataCache, writeOk, type WriteEnv,
} from '../../../../src/server/portal-write-shared';

const ID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;

export const onRequestPatch: PagesFunction<WriteEnv> = async ({ request, env, params }) => {
  const id = String(params.id ?? '');
  if (!ID.test(id)) return portalNotFound();

  const begun = await beginWrite(request, env, params.slug, { schema: false });
  if (!begun.ok) return begun.response;
  const { ctx } = begun;
  if (ctx.viewer.role !== 'admin') return portalNotFound();

  const edit = readCardEdit(ctx.body);
  if (!edit) return portalNotFound();

  const card = await fetchOwnedCard(env.NOTION_TOKEN, ctx.record.pageId, id);
  if (!card) return portalNotFound();

  let linked: string[] = [];
  if (edit.feeds !== undefined) {
    if (!canFeed(card)) return portalNotFound();
    linked = feedsDiff(card.feeds, edit.feeds).added;
    for (const pieceId of linked) {
      if (!await isClientPiece(env.NOTION_TOKEN, ctx.record.pageId, pieceId)) return portalNotFound();
    }
  }

  const artist = ctx.record.client.artist ?? '';
  const saved = await patchCalendarPage(env.NOTION_TOKEN, id,
    stampEdit(cardProperties(edit, card, artist), 'admin'));
  if (!saved) return portalNotFound();

  // The link is made. A Film By that did not follow is put right the
  // next time the session moves, and is not a reason to say the save
  // failed.
  let filmed = 0;
  if (linked.length) {
    try {
      filmed = await setFilmBy(env.NOTION_TOKEN, linked, card.date, 'Blueprint');
    } catch (err) {
      console.error('card: linked, but Film By did not follow', id, err);
    }
  }

  await bustDataCache(ctx.slug, env);
  return writeOk({
    ok: true, id,
    ...(edit.title !== undefined ? { title: cleanItemTitle(edit.title, artist).title } : {}),
    ...(edit.brief !== undefined ? { brief: edit.brief } : {}),
    ...(edit.notes !== undefined ? { notes: edit.notes } : {}),
    ...(edit.feeds !== undefined ? { feeds: edit.feeds, filmBy: filmed ? card.date : null } : {}),
  });
};

export const onRequest: PagesFunction<WriteEnv> = async ({ request, next }) => {
  if (request.method === 'PATCH') return next();
  return portalNotFound();
};
