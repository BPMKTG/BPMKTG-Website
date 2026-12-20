/* ──────────────────────────────────────────────────────────────
   POST /portal/hq/notice — "Got it" on something a client did.

     { id }    the notice to clear

   Admin only. It clears the note on Today and nothing else: the
   moment it was about is already in Notion's trash.
   ────────────────────────────────────────────────────────────── */

import { hqJson, type HqEnv } from '../../../src/server/hq-auth';
import { dismissNotice, type NoticeEnv } from '../../../src/server/hq-notices';
import { portalNotFound } from '../../../src/server/portal-auth';
import { beginPlaybookWrite } from '../../../src/server/playbooks';

type Env = HqEnv & NoticeEnv;

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const gate = await beginPlaybookWrite(request, env);
  if (!gate.ok) return gate.response;
  const id = typeof gate.body.id === 'string' ? gate.body.id : '';
  const ok = await dismissNotice(env, id);
  return ok ? hqJson({ ok: true }) : hqJson({ ok: false, error: 'invalid', rejected: ['id'] }, 400);
};

export const onRequest: PagesFunction<Env> = async ({ request, next }) => {
  if (request.method === 'POST') return next();
  return portalNotFound();
};
