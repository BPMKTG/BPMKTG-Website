/* ──────────────────────────────────────────────────────────────
   GET /portal/hq/tour?slug=<slug> — who at one client has done what
   with the tutorial.

   Admin only. Each person is a handle in the store; here it is
   matched against the client's own Portal Emails, hashed the way
   sign-in hashes them, so HQ can show an address instead of a hash.

   POST /portal/hq/tour — remember what one of us did with HQ's own
   tutorial. The same events a client's portal sends. While the HQ
   launch switch is off it answers { recorded: false } and writes
   nothing. One small record in PORTAL_KV, nothing in Notion.
   ────────────────────────────────────────────────────────────── */

import { TOUR_LAUNCHED, TOUR_STEPS, readTourEvent, tourSummary } from '../../../src/data/tutorial';
import { beginHq, hqJson, type HqEnv } from '../../../src/server/hq-auth';
import { isValidSlug, normaliseSlug, portalNotFound } from '../../../src/server/portal-auth';
import { findClientBySlug } from '../../../src/server/portal-notion';
import { isJsonRequest, isSameOrigin, readJsonBody } from '../../../src/server/portal-write';
import { listTours, recordHqTour, tourOn, type TourEnv } from '../../../src/server/tour';

type Env = HqEnv & TourEnv;

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const gate = await beginHq(request, env);
  if (!gate.ok) return gate.response;
  const slug = normaliseSlug(new URL(request.url).searchParams.get('slug') ?? '');
  if (!isValidSlug(slug)) return hqJson({ ok: false, error: 'invalid' }, 400);

  try {
    const record = await findClientBySlug(env.NOTION_TOKEN, slug);
    if (!record) return hqJson({ ok: false, error: 'invalid' }, 400);
    const people = await listTours(env, slug, record.portalEmails);
    const total = TOUR_STEPS.filter((s) => s.audience === 'client' && !s.infoOnly).length;
    return hqJson({
      ok: true,
      on: tourOn(request, env, 'client'),
      launched: TOUR_LAUNCHED.client,
      stored: !!env.PORTAL_KV?.list,
      total,
      people: people.map((p) => ({
        who: p.who,
        email: p.email,
        prompted: p.state.prompted ?? null,
        seen: p.state.seen.length,
        last: p.state.runs[p.state.runs.length - 1] ?? null,
        summary: tourSummary(p.state),
      })),
    });
  } catch (err) {
    console.error('hq: reading the tutorial records threw', slug, err);
    return hqJson({ ok: false, error: 'failed' }, 502);
  }
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const gate = await beginHq(request, env);
  if (!gate.ok) return gate.response;
  if (!isSameOrigin(request) || !isJsonRequest(request)) return portalNotFound();
  if (!tourOn(request, env, 'hq')) return hqJson({ ok: true, recorded: false });
  const body = await readJsonBody(request);
  const ev = body ? readTourEvent(body, 'hq') : null;
  if (!ev) return hqJson({ ok: false, error: 'invalid' }, 400);
  try {
    return hqJson({ ok: true, recorded: await recordHqTour(env, gate.viewer.who, ev) });
  } catch (err) {
    console.error('hq: recording the tutorial threw', err);
    return hqJson({ ok: false, error: 'not_saved' }, 502);
  }
};

export const onRequest: PagesFunction<Env> = async ({ request, next }) => {
  if (request.method === 'GET' || request.method === 'POST') return next();
  return portalNotFound();
};
