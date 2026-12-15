/* ──────────────────────────────────────────────────────────────
   /portal/<slug>/todos/<id>

     PATCH   tick, untick or skip it, or change what it says.
     DELETE  archive it.

   Three checks, all here, because the id comes from whoever is asking:

     1. the page is a Client To-Dos row whose Client is this slug's
        client (read from Notion, not from the request),
     2. changing the words, date, moment or note, and deleting, are for
        whoever added it: a client only their own, one of us any,
     3. a moment named is one this client's calendar shows them.

   Ticking and skipping are open to anyone who can see the to-do. Done By and Done At
   are stamped from the session and the clock, and cleared when undone;
   neither can be sent in.
   ────────────────────────────────────────────────────────────── */

import { canEditTodo, patchEdits, readTodoPatch, todoParty } from '../../../../src/data/todos';
import { portalNotFound } from '../../../../src/server/portal-auth';
import { beginWrite, bustDataCache, writeOk, type WriteEnv } from '../../../../src/server/portal-write-shared';
import { archiveTodo, fetchOwnedTodo, isClientMoment, updateTodo } from '../../../../src/server/todos';

const ID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;

export const onRequestPatch: PagesFunction<WriteEnv> = async ({ request, env, params }) => {
  const id = String(params.id ?? '');
  if (!ID.test(id)) return portalNotFound();

  const begun = await beginWrite(request, env, params.slug, { schema: false });
  if (!begun.ok) return begun.response;
  const { ctx } = begun;

  const patch = readTodoPatch(ctx.body, false);
  if (!patch || !Object.keys(patch).length) return portalNotFound();

  const todo = await fetchOwnedTodo(env.NOTION_TOKEN, ctx.record.pageId, id);
  if (!todo) return portalNotFound();

  if (patchEdits(patch) && !canEditTodo(todo, ctx.viewer.role)) return portalNotFound();
  if (patch.momentId && !(await isClientMoment(env.NOTION_TOKEN, ctx.record, patch.momentId))) {
    return portalNotFound();
  }
  // Already ticked, or already not: the stamp it has is the true one,
  // and a double tap must not move Done At.
  if (patch.done === todo.done) delete patch.done;
  if (patch.skipped === todo.skipped) delete patch.skipped;
  // Ticking a skipped one: it got done after all, so it is not skipped.
  if (patch.done && todo.skipped) patch.skipped = false;
  if (!Object.keys(patch).length) return writeOk({ ok: true, todo, changed: false });

  const saved = await updateTodo(env.NOTION_TOKEN, id, patch, todoParty(ctx.viewer.role));
  if (!saved) return portalNotFound();

  await bustDataCache(ctx.slug, env);
  return writeOk({ ok: true, todo: saved, changed: true });
};

export const onRequestDelete: PagesFunction<WriteEnv> = async ({ request, env, params }) => {
  const id = String(params.id ?? '');
  if (!ID.test(id)) return portalNotFound();

  const begun = await beginWrite(request, env, params.slug, { schema: false });
  if (!begun.ok) return begun.response;
  const { ctx } = begun;

  const todo = await fetchOwnedTodo(env.NOTION_TOKEN, ctx.record.pageId, id);
  if (!todo || !canEditTodo(todo, ctx.viewer.role)) return portalNotFound();

  if (!(await archiveTodo(env.NOTION_TOKEN, id))) return portalNotFound();

  await bustDataCache(ctx.slug, env);
  return writeOk({ ok: true, id });
};

export const onRequest: PagesFunction<WriteEnv> = async ({ request, next }) => {
  if (request.method === 'PATCH' || request.method === 'DELETE') return next();
  return portalNotFound();
};
