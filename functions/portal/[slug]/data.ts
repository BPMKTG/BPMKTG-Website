/* ──────────────────────────────────────────────────────────────
   GET /portal/<slug>/data — the client's own whitelisted data.

   Requires a session cookie: either this client's own, or the admin
   cookie, which opens every client's portal. Knows nothing about how
   either was obtained.

   An admin sees EXACTLY what the client sees. The only thing the
   payload says about them is `viewer`, which the header uses to draw a
   client switcher and a log-out.

   Everything it returns was assembled property by property from the
   whitelists in src/data/portal.ts. No Notion page object reaches this
   file intact.
   ────────────────────────────────────────────────────────────── */

import {
  fetchCalendar,
  fetchContentAndDeliveries,
  fetchContentSchema,
  fetchPortalClients,
  fetchSnapshots,
  findClientBySlug,
} from '../../../src/server/portal-notion';
import { fetchTodos } from '../../../src/server/todos';
import {
  fetchClientAudits,
  fetchPortalAudits,
  toAdminAudit,
} from '../../../src/server/audit-data';
import { clientSnapshots, toAdminSnapshot } from '../../../src/server/report-data';
import {
  DATA_CACHE_SECONDS,
  isValidSlug,
  normaliseSlug,
  portalDataKey,
  portalNotFound,
  readViewer,
  sessionSecret,
} from '../../../src/server/portal-auth';
import { readBrief } from '../../../src/server/brief';
import type { PortalPayload } from '../../../src/data/portal';
import { trimForType } from '../../../src/data/client-types';
import { shapeDelivery } from '../../../src/server/deliveries';
import { ownBuckets } from '../../../src/data/portal-content';
import { resolveDeliveries } from '../../../src/data/deliveries';
import { attachSlides } from '../../../src/server/slides';

interface Env {
  NOTION_TOKEN: string;
  PORTAL_SECRET?: string;
  /** Where the brand brief lives. Optional: a deployment without it
   *  is a portal with no brief, not a broken one. */
  REPORTS_BUCKET?: R2Bucket;
  /** The Content Vault's database. Only whether it is bound is read
   *  here: a portal on a deployment without it has no Vault tab. */
  VAULT_DB?: unknown;
}



import { readTour, tourOn, type TourEnv } from '../../../src/server/tour';

export const onRequestGet: PagesFunction<Env> = async ({ request, env, params }) => {
  if (!env.NOTION_TOKEN) {
    console.error("portal: NOTION_TOKEN isn't set");
    return portalNotFound();
  }

  const slug = normaliseSlug(params.slug as string);
  if (!isValidSlug(slug)) return portalNotFound();

  // Auth first, always. The cache is read only after the session is
  // verified, so a cached payload can never be served to a stranger.
  const viewer = await readViewer(request, sessionSecret(env), slug);
  if (!viewer) return portalNotFound();

  // The switcher's list is the one thing an admin gets that a client
  // does not, so it is fetched per request and never cached with the
  // payload. The cached body is identical for both roles.
  const clients = viewer.role === 'admin'
    ? await fetchPortalClients(env.NOTION_TOKEN).catch((err) => {
        console.error('portal: listing clients for the switcher threw', err);
        return [];
      })
    : [];
  // The tutorial: whether it is on, and what this person has seen of
  // it. A client's own session only. One of us looking at a client's
  // portal is never prompted and never has anything recorded.
  const tour = viewer.role === 'client' && tourOn(request, env as TourEnv, 'client')
    ? await readTour(env as TourEnv, slug, viewer.who).then((s) => ({ prompted: !!s.prompted, seen: s.seen }))
    : null;
  const viewerBlock = {
    role: viewer.role, ...(env.VAULT_DB ? { vault: true } : {}), ...(clients.length ? { clients } : {}),
    ...(tour ? { tour } : {}),
  };

  // Drafts and controls. Read per request and grafted on the way out,
  // never written into the cached body: the cache is keyed by client,
  // so anything cached with it would be served to that client on the
  // next hit. An unpublished month must not be one cache entry away
  // from the person it is about.
  const adminBlock = viewer.role === 'admin'
    ? await adminExtras(env.NOTION_TOKEN, slug)
    : null;

  const cache = caches.default;
  const key = portalDataKey(slug);

  const hit = await cache.match(key).catch(() => undefined);
  if (hit) return withHeaders(await graft(hit, viewerBlock, adminBlock), 'hit');

  let payload: PortalPayload;
  try {
    const record = await findClientBySlug(env.NOTION_TOKEN, slug);
    // A valid session for a client who has since been deleted or had
    // their portal switched off gets the same 404 as everyone else.
    if (!record || !record.portalEnabled) return portalNotFound();

    const [calendar, snapshots, pipeline, contentSchema, audits, brief, todos] = await Promise.all([
      fetchCalendar(env.NOTION_TOKEN, record.pageId, record.client.artist),
      fetchSnapshots(env.NOTION_TOKEN, record.pageId),
      fetchContentAndDeliveries(env.NOTION_TOKEN, record.pageId),
      fetchContentSchema(env.NOTION_TOKEN),
      // Published client audits only, filtered on the server. A draft
      // teardown is not in this list at all, so there is nothing for
      // the browser to decide not to draw.
      fetchPortalAudits(env.NOTION_TOKEN, record.pageId).catch((err) => {
        console.error('portal: audits threw', err);
        return [];
      }),
      // The pointer comes off the row we already have, so a pasted
      // link costs nothing and only a PDF of ours costs a HEAD. Never
      // a throw. The brief is the same for both roles, so unlike the
      // admin block it belongs in the cached body: a client who sees
      // it is meant to.
      readBrief(env, record.slug, record.brandBriefUrl),
      // The to-dos somebody typed in. Their own database, so a failure
      // here costs the home page that part of one card and nothing
      // else: the calendar, the board and the reports still load.
      fetchTodos(env.NOTION_TOKEN, record.pageId).catch((err) => {
        console.error('portal: to-dos threw', err);
        return [];
      }),
    ]);

    // What this type of client is not sent, taken out here so that no
    // screen has to remember not to draw it. An artist's payload comes
    // back from this untouched.
    const content = pipeline.content;
    // The slides of each carousel and story sequence. In the cached
    // body, which a client is served, so built as a client sees them:
    // no filename, no folder, no reason a slide failed.
    await attachSlides(env.REPORTS_BUCKET, content, () => record.slug);
    // A client whose buckets are their own is shown only theirs, and
    // told they may name a new one. Everyone else gets the shared list
    // exactly as Notion has it.
    const schema = record.type.features.ownBuckets
      ? { ...contentSchema, bucket: ownBuckets(contentSchema.bucket, content), ownBuckets: true }
      : contentSchema;
    payload = trimForType(
      { client: record.client, brief, calendar, snapshots, content, contentSchema: schema, audits },
      record.type,
    );
    payload.todos = todos;
    // A film session names the pieces it feeds by id. A client is only
    // told about the ones already in their own list: a piece we have
    // hidden is not named to them, even by id.
    const seen = new Set(content.map((c) => c.id.replace(/-/g, '')));
    for (const row of payload.calendar) {
      if (!row.feeds) continue;
      const mine = row.feeds.filter((id) => seen.has(id.replace(/-/g, '')));
      if (mine.length) row.feeds = mine; else delete row.feeds;
    }
    // What we owe a client who posts for themselves. Only a type that
    // has deliveries is sent the list, empty or not, so an artist's
    // payload has no such key.
    if (record.type.features.deliveries) {
      // One made by applying a playbook hangs off its step; file it
      // under that step's competition.
      payload.deliveries = resolveDeliveries(pipeline.deliveryPages.map(shapeDelivery),
        calendar.filter((i) => i.kind !== 'Moment' && !i.momentType)
          .map((i) => ({ id: i.id, momentId: i.moment?.id ?? null })));
    }
  } catch (err) {
    console.error('portal: data build threw', err);
    return portalNotFound();
  }

  const body = JSON.stringify(payload);

  // s-maxage, not max-age: the shared cache may keep this for a minute,
  // the client's browser must not keep it at all.
  const cacheable = new Response(body, {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': `s-maxage=${DATA_CACHE_SECONDS}`,
    },
  });
  await cache.put(key, cacheable.clone()).catch(() => {});

  return withHeaders(await graft(cacheable, viewerBlock, adminBlock), 'miss');
};

/** Puts `viewer` on the payload on the way out.
 *
 *  Not baked into the cached body: the cache is per client, not per
 *  viewer, and one admin's client list must never be served to the
 *  client whose portal it was cached in. Cheaper than it looks, and a
 *  great deal cheaper than two cache entries that can disagree. */
async function graft(res: Response, viewer: unknown, admin: unknown): Promise<Response> {
  const payload = await res.clone().json() as Record<string, unknown>;
  payload.viewer = viewer;
  if (admin) payload.admin = admin;
  return new Response(JSON.stringify(payload), { headers: res.headers });
}

/**
 * The admin-only half of the payload.
 *
 * Three extra Notion queries, including its own client lookup: this
 * runs before the cache is read, where there is no record to reuse,
 * and a cached hit has to be able to carry the admin block too. Which
 * is why the whole thing is behind the role check rather than fetched
 * for everyone and filtered later. Failure here
 * returns null rather than throwing: a Notion hiccup should cost
 * Mason the publish buttons for sixty seconds, not take the client's
 * portal down with it.
 *
 * Audit parse warnings are NOT here. Finding out which H2 headings a
 * page is missing means reading every audit's body, which is a dozen
 * block requests per portal load. They come back from the Generate PDF
 * response instead, at the moment Mason is actually looking.
 */
async function adminExtras(token: string, slug: string) {
  try {
    const record = await findClientBySlug(token, slug);
    if (!record) return null;
    const [snapshots, audits] = await Promise.all([
      clientSnapshots(token, record.pageId),
      fetchClientAudits(token, record.pageId),
    ]);
    return {
      snapshots: snapshots.map(toAdminSnapshot),
      audits: audits.map(toAdminAudit),
    };
  } catch (err) {
    console.error('portal: admin extras threw', slug, err);
    return null;
  }
}

/** The browser never caches a portal payload, whatever the shared cache
 *  did. Re-headered on the way out rather than at construction so the
 *  cached copy keeps its s-maxage. */
function withHeaders(res: Response, state: 'hit' | 'miss'): Response {
  return new Response(res.body, {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store, private',
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Portal-Cache': state,
    },
  });
}

export const onRequest: PagesFunction<Env> = async ({ request, next }) => {
  if (request.method === 'GET') return next();
  return portalNotFound();
};
