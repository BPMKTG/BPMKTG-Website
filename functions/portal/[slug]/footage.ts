/* ─────────────────────────────────────────────────────────────────
   POST /portal/<slug>/footage — where a client keeps their footage.

     { storage: 'Google Drive' | 'Dropbox' | 'Other', other?: string }

   Asked once, on the Files tab, of a client who was never asked at
   intake. The client's own session only: one of us looking at their
   portal gets { saved: false } and nothing is written. An answer
   already on the Clients row is left as it is.

   Data only. Nothing reads it to decide where footage comes from.
   ───────────────────────────────────────────────────────────────── */

import {
  FOOTAGE_FIELD, FOOTAGE_OTHER_FIELD, readFootageAnswer,
} from '../../../src/data/footage-storage';
import { portalNotFound } from '../../../src/server/portal-auth';
import { patchPage } from '../../../src/server/portal-notion';
import { beginWrite, bustDataCache, writeOk, type WriteEnv } from '../../../src/server/portal-write-shared';

export const onRequestPost: PagesFunction<WriteEnv> = async ({ request, env, params }) => {
  const begun = await beginWrite(request, env, params.slug, { schema: false });
  if (!begun.ok) return begun.response;
  const { ctx } = begun;

  const answer = readFootageAnswer(ctx.body);
  if (!answer) return portalNotFound();

  if (ctx.viewer.role !== 'client') return writeOk({ ok: true, saved: false, preview: true });
  const have = ctx.record.client.footageStorage;
  if (have) return writeOk({ ok: true, saved: false, storage: have });

  const ok = await patchPage(env.NOTION_TOKEN, ctx.record.pageId, {
    [FOOTAGE_FIELD]: { select: { name: answer.storage } },
    [FOOTAGE_OTHER_FIELD]: {
      rich_text: answer.other ? [{ type: 'text', text: { content: answer.other } }] : [],
    },
  }, 'footage storage');
  if (!ok) return writeOk({ ok: false, error: 'not_saved' }, 502);

  await bustDataCache(ctx.slug, env);
  return writeOk({ ok: true, saved: true, storage: answer.storage });
};

export const onRequest: PagesFunction<WriteEnv> = async ({ request, next }) => {
  if (request.method === 'POST') return next();
  return portalNotFound();
};
