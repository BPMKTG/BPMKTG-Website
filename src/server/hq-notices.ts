/* ──────────────────────────────────────────────────────────────
   Things a client did that we should hear about, on HQ's Today.

   A moment a client deletes is in Notion's trash a second later, so
   there is no row left to carry the news the way "Pending Blueprint"
   carries an added one. The news is kept in KV instead: one small
   record per deleted moment, read on every HQ load (never from the
   ninety-second cache) and removed when one of us presses "Got it".
   It goes by itself after thirty days, when the trash does.

   Nothing here can fail a delete. Without KV there is simply no
   notice.
   ────────────────────────────────────────────────────────────── */

export interface HqNotice {
  /** The deleted moment's id, without dashes. Also how it is dismissed. */
  id: string;
  kind: 'moment-deleted';
  slug: string;
  client: string;
  title: string;
  /** The day the moment was to happen. */
  date: string | null;
  steps: number;
  pieces: number;
  /** Finished steps left on the calendar. */
  kept: number;
  at: string;
}

interface NoticeKv {
  get: (key: string) => Promise<string | null>;
  put: (key: string, value: string, opts?: { expirationTtl?: number }) => Promise<void>;
  delete: (key: string) => Promise<void>;
  list?: (o: { prefix: string; cursor?: string }) => Promise<{ keys: Array<{ name: string }>; list_complete?: boolean; cursor?: string }>;
}
export interface NoticeEnv { PORTAL_KV?: NoticeKv }

const PREFIX = 'hq:note:';
const TTL_SECONDS = 30 * 24 * 60 * 60;
const MOST = 40;
const flat = (id: string) => String(id ?? '').replace(/-/g, '').toLowerCase();
const text = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const count = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : 0);

function parse(raw: string | null): HqNotice | null {
  if (!raw) return null;
  try {
    const n = JSON.parse(raw);
    if (n?.kind !== 'moment-deleted' || !/^[0-9a-f]{32}$/.test(String(n.id))) return null;
    return {
      id: n.id, kind: 'moment-deleted', slug: text(n.slug, 80), client: text(n.client, 80),
      title: text(n.title, 140), date: /^\d{4}-\d{2}-\d{2}/.test(String(n.date)) ? String(n.date).slice(0, 10) : null,
      steps: count(n.steps), pieces: count(n.pieces), kept: count(n.kept), at: text(n.at, 40),
    };
  } catch { return null; }
}

/**
 * A client deleted a moment, or carried on deleting one. Called once
 * per request that removed something, so a moment taken down in two
 * turns is one notice with both turns' numbers.
 */
export async function noteMomentDeleted(env: NoticeEnv, o: {
  id: string; slug: string; client: string; title: string; date: string | null;
  steps: number; pieces: number; kept: number;
}): Promise<void> {
  const kv = env.PORTAL_KV;
  if (!kv) return;
  try {
    const key = PREFIX + flat(o.id);
    const was = parse(await kv.get(key));
    const now: HqNotice = {
      id: flat(o.id), kind: 'moment-deleted', slug: o.slug, client: text(o.client, 80), title: text(o.title, 140),
      date: o.date, steps: (was?.steps ?? 0) + count(o.steps), pieces: (was?.pieces ?? 0) + count(o.pieces),
      kept: count(o.kept), at: new Date().toISOString(),
    };
    await kv.put(key, JSON.stringify(now), { expirationTtl: TTL_SECONDS });
  } catch (err) {
    console.error('hq: a moment-deleted notice was not kept', o.slug, err);
  }
}

/** Every notice waiting, newest first. */
export async function listNotices(env: NoticeEnv): Promise<HqNotice[]> {
  const kv = env.PORTAL_KV;
  if (!kv?.list) return [];
  try {
    const got = await kv.list({ prefix: PREFIX });
    const out = await Promise.all(got.keys.slice(0, MOST).map(async (k) => parse(await kv.get(k.name))));
    return (out.filter(Boolean) as HqNotice[]).sort((a, b) => b.at.localeCompare(a.at));
  } catch (err) {
    console.error('hq: notices could not be read', err);
    return [];
  }
}

/** One of us has seen it. */
export async function dismissNotice(env: NoticeEnv, id: string): Promise<boolean> {
  const kv = env.PORTAL_KV;
  if (!kv || !/^[0-9a-f]{32}$/.test(flat(id))) return false;
  try { await kv.delete(PREFIX + flat(id)); return true; } catch { return false; }
}
