/* ──────────────────────────────────────────────────────────────
   The tutorial, server side: whether it is on, and what is
   remembered about each person.

   A person is the handle signed into their session: the first 16 hex
   of their address's SHA-256. Two people who sign in with the same
   address are one person here.

   It is kept in PORTAL_KV, one small record per person per client,
   and one per person for HQ's own tutorial:

       tour:client:<slug>:<who>
       tour:hq:<who>

   Nothing about the tutorial is ever written to Notion.
   ────────────────────────────────────────────────────────────── */

import {
  TOUR_LAUNCHED, applyTourEvent, emptyTour, type TourAudience, type TourEvent, type TourState,
} from '../data/tutorial';
import { sha256Hex } from './portal-auth';

export interface TourKv {
  get: (key: string) => Promise<string | null>;
  put: (key: string, value: string, opts?: { expirationTtl?: number }) => Promise<void>;
  list?: (opts: { prefix: string; cursor?: string }) => Promise<{
    keys: Array<{ name: string }>; list_complete?: boolean; cursor?: string;
  }>;
}

export interface TourEnv {
  PORTAL_KV?: TourKv;
  /** Local testing only: "client", "hq" or "client,hq" turns the
   *  tutorial on for a server on localhost while the launch switch is
   *  still off. Ignored anywhere else. */
  TOUR_FORCE?: string;
}

const isLocal = (request: Request): boolean => {
  try {
    const host = new URL(request.url).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  } catch { return false; }
};

/** Is the tutorial on for this audience, for this request? */
export function tourOn(request: Request, env: TourEnv, audience: TourAudience): boolean {
  if (TOUR_LAUNCHED[audience]) return true;
  return isLocal(request) && (env.TOUR_FORCE ?? '').split(',').map((s) => s.trim()).includes(audience);
}

const HANDLE = /^[0-9a-f]{1,32}$/;
export const tourPrefix = (slug: string): string => `tour:client:${slug}:`;
export const tourKey = (slug: string, who: string): string => `${tourPrefix(slug)}${who}`;

function parse(raw: string | null): TourState {
  if (!raw) return emptyTour();
  try {
    const v = JSON.parse(raw) as Partial<TourState>;
    return {
      ...(typeof v.prompted === 'string' ? { prompted: v.prompted } : {}),
      seen: Array.isArray(v.seen) ? v.seen.filter((s): s is string => typeof s === 'string') : [],
      runs: Array.isArray(v.runs) ? v.runs : [],
    };
  } catch { return emptyTour(); }
}

export async function readTour(env: TourEnv, slug: string, who: string): Promise<TourState> {
  if (!env.PORTAL_KV || !HANDLE.test(who)) return emptyTour();
  try { return parse(await env.PORTAL_KV.get(tourKey(slug, who))); } catch { return emptyTour(); }
}

/* HQ's own tutorial: one record for each of us, by the same handle. */
export const hqTourKey = (who: string): string => `tour:hq:${who}`;

export async function readHqTour(env: TourEnv, who: string): Promise<TourState> {
  if (!env.PORTAL_KV || !HANDLE.test(who)) return emptyTour();
  try { return parse(await env.PORTAL_KV.get(hqTourKey(who))); } catch { return emptyTour(); }
}

/** One event of ours, remembered. False when there is nowhere to keep it. */
export async function recordHqTour(env: TourEnv, who: string, ev: TourEvent): Promise<boolean> {
  if (!env.PORTAL_KV || !HANDLE.test(who)) return false;
  const next = applyTourEvent(await readHqTour(env, who), ev, new Date().toISOString());
  await env.PORTAL_KV.put(hqTourKey(who), JSON.stringify(next));
  return true;
}

/** One event, remembered. False when there is nowhere to keep it. */
export async function recordTour(env: TourEnv, slug: string, who: string, ev: TourEvent): Promise<boolean> {
  if (!env.PORTAL_KV || !HANDLE.test(who)) return false;
  const now = await readTour(env, slug, who);
  const next = applyTourEvent(now, ev, new Date().toISOString());
  await env.PORTAL_KV.put(tourKey(slug, who), JSON.stringify(next));
  return true;
}

export interface TourPerson {
  who: string;
  /** The address on the client's Portal Emails list this handle is
   *  the hash of. Null when the address has since been taken off. */
  email: string | null;
  state: TourState;
}

/** Everyone at one client who has a tutorial record, named. HQ only:
 *  the addresses come from the client's own Portal Emails, hashed the
 *  way sign-in hashes them, so a handle is told apart by matching. */
export async function listTours(env: TourEnv, slug: string, emails: string[]): Promise<TourPerson[]> {
  const kv = env.PORTAL_KV;
  if (!kv?.list) return [];
  const names: string[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 5; page++) {
    const got = await kv.list({ prefix: tourPrefix(slug), ...(cursor ? { cursor } : {}) });
    names.push(...got.keys.map((k) => k.name));
    if (got.list_complete !== false || !got.cursor) break;
    cursor = got.cursor;
  }
  const byHandle = new Map<string, string>();
  for (const email of emails) byHandle.set((await sha256Hex(email)).slice(0, 16), email);

  const people = await Promise.all(names.map(async (name) => {
    const who = name.slice(tourPrefix(slug).length);
    return { who, email: byHandle.get(who) ?? null, state: parse(await kv.get(name)) };
  }));
  // Someone on the list who has not opened the portal since launch
  // has no record. They are shown too, so "nobody has seen it" and
  // "nothing was recorded" do not look the same.
  for (const [who, email] of byHandle) {
    if (!people.some((p) => p.who === who)) people.push({ who, email, state: emptyTour() });
  }
  // By address, with anyone no longer on the list last.
  return people.sort((a, b) => Number(!a.email) - Number(!b.email) || (a.email ?? a.who).localeCompare(b.email ?? b.who));
}
