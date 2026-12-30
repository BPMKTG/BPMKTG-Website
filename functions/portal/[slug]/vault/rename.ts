/* ─────────────────────────────────────────────────────────────────
   POST /portal/<slug>/vault/rename   rename a moment in the Vault.

     { from: "sunset service", to: "Sunset Service I" }

   For a moment that is named by its folder, which is how footage
   from before Blueprint is filed. The client, or one of us. Every
   file under the old name takes the new one, and later syncs read
   the folder as the new name. A moment on the calendar is renamed on
   the calendar, and is not touched here. Nothing in Drive changes.
   ───────────────────────────────────────────────────────────────── */

import { cleanShowName } from '../../../../src/data/vault';
import { portalNotFound } from '../../../../src/server/portal-auth';
import { overLimit } from '../../../../src/server/portal-write-shared';
import { beginVault, vaultJson, type VaultRouteEnv } from '../../../../src/server/vault';
import { renameShow } from '../../../../src/server/vault-db';

export const onRequestPost: PagesFunction<VaultRouteEnv> = async ({ request, env, params }) => {
  const begun = await beginVault(request, env, params.slug, { post: true });
  if (!begun.ok) return begun.response;
  const { ctx } = begun;
  if (await overLimit('vr', ctx.slug, 30, 60)) return vaultJson({ ok: false, error: 'slow_down' }, 429);
  const from = cleanShowName(ctx.body.from);
  const to = cleanShowName(ctx.body.to);
  if (!from || !to) return portalNotFound();
  if (from === to) return vaultJson({ ok: true, changed: 0 });
  const changed = await renameShow(ctx.db, ctx.client, from, to, { now: Date.now(), by: ctx.admin ? 'admin' : 'client' });
  return vaultJson({ ok: true, changed });
};

export const onRequest: PagesFunction<VaultRouteEnv> = async ({ request, next }) => {
  if (request.method === 'POST') return next();
  return portalNotFound();
};
