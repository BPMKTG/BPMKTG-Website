/* ──────────────────────────────────────────────────────────────
   POST /portal/<slug>/tour — remember what a person did with the
   tutorial.

     { event: 'prompted' }                         the first-time prompt was shown
     { event: 'start',  mode, page }               they started it
     { event: 'exit',   mode, page, step, n, of, seen }
     { event: 'finish', mode, page, seen }
     { event: 'seen',   seen }                     steps shown outside a run

   A client's own session only. One of us looking at a client's portal
   gets { recorded: false } and nothing is written: a preview must not
   make it look as though the client has seen anything. The same
   answer while the tutorial is switched off.

   It writes one small record to PORTAL_KV and nothing to Notion.
   ────────────────────────────────────────────────────────────── */

import { readTourEvent } from '../../../src/data/tutorial';
import {
  isValidSlug, normaliseSlug, portalNotFound, readViewer, sessionSecret,
} from '../../../src/server/portal-auth';
import { isJsonRequest, isSameOrigin, readJsonBody } from '../../../src/server/portal-write';
import { writeOk } from '../../../src/server/portal-write-shared';
import { recordTour, tourOn, type TourEnv } from '../../../src/server/tour';

interface Env extends TourEnv { NOTION_TOKEN: string; PORTAL_SECRET?: string }

export const onRequestPost: PagesFunction<Env> = async ({ request, env, params }) => {
  if (!isSameOrigin(request) || !isJsonRequest(request)) return portalNotFound();
  const slug = normaliseSlug(params.slug as string);
  if (!isValidSlug(slug)) return portalNotFound();
  const viewer = await readViewer(request, sessionSecret(env), slug);
  if (!viewer) return portalNotFound();

  if (viewer.role !== 'client' || !tourOn(request, env, 'client')) {
    return writeOk({ ok: true, recorded: false });
  }
  const body = await readJsonBody(request);
  const ev = body ? readTourEvent(body, 'client') : null;
  if (!ev) return writeOk({ ok: false, error: 'invalid' }, 400);

  try {
    return writeOk({ ok: true, recorded: await recordTour(env, slug, viewer.who, ev) });
  } catch (err) {
    console.error('tour: recording threw', slug, err);
    return writeOk({ ok: false, error: 'not_saved' }, 502);
  }
};

export const onRequest: PagesFunction<Env> = async ({ request, next }) => {
  if (request.method === 'POST') return next();
  return portalNotFound();
};
