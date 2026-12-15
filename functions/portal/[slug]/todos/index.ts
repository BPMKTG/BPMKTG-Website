/* ──────────────────────────────────────────────────────────────
   /portal/<slug>/todos

     GET   the client's to-dos, as the home page draws them. Read by
           HQ's client page; the portal itself gets them in its data
           payload.
     POST  add one.

   Whose to-dos is decided by the slug the signed session was issued
   for, never by anything in the request. A client's session is for
   one slug; ours is for any. Every failure is the portal's one 404.
   ────────────────────────────────────────────────────────────── */

import { readTodoPatch, todoParty } from '../../../../src/data/todos';
import {
  isValidSlug, normaliseSlug, portalNotFound, readViewer, sessionSecret,
} from '../../../../src/server/portal-auth';
import { findClientBySlug } from '../../../../src/server/portal-notion';
import { beginWrite, bustDataCache, writeOk, type WriteEnv } from '../../../../src/server/portal-write-shared';
import { createTodo, fetchTodos, isClientMoment } from '../../../../src/server/todos';

export const onRequestGet: PagesFunction<WriteEnv> = async ({ request, env, params }) => {
  if (!env.NOTION_TOKEN) return portalNotFound();
  const slug = normaliseSlug(params.slug as string);
  if (!isValidSlug(slug)) return portalNotFound();
  const viewer = await readViewer(request, sessionSecret(env), slug);
  if (!viewer) return portalNotFound();

  try {
    const record = await findClientBySlug(env.NOTION_TOKEN, slug);
    if (!record || !record.portalEnabled) return portalNotFound();
    return writeOk({ ok: true, todos: await fetchTodos(env.NOTION_TOKEN, record.pageId) });
  } catch (err) {
    console.error('todos: list threw', slug, err);
    return portalNotFound();
  }
};

export const onRequestPost: PagesFunction<WriteEnv> = async ({ request, env, params }) => {
  const begun = await beginWrite(request, env, params.slug, { schema: false });
  if (!begun.ok) return begun.response;
  const { ctx } = begun;

  const patch = readTodoPatch(ctx.body, true);
  if (!patch) return portalNotFound();
  delete patch.done;
  delete patch.skipped;

  if (patch.momentId && !(await isClientMoment(env.NOTION_TOKEN, ctx.record, patch.momentId))) {
    return portalNotFound();
  }

  const todo = await createTodo(env.NOTION_TOKEN, ctx.record.pageId, patch, todoParty(ctx.viewer.role));
  if (!todo) return portalNotFound();

  await bustDataCache(ctx.slug, env);
  return writeOk({ ok: true, todo });
};

export const onRequest: PagesFunction<WriteEnv> = async ({ request, next }) => {
  if (request.method === 'GET' || request.method === 'POST') return next();
  return portalNotFound();
};
