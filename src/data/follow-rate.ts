/* ───────────────────────────────────────────────────────────────
   Followers per 1K views: how well content turns viewers into
   followers.

   Worked out, never stored. Per platform, per snapshot:

       follows ÷ views × 1,000

   "<Platform> · Follows (28d)" is follows before unfollows, and is
   used when it has a value. Otherwise "· Net Follows (28d)" is used
   and the number is called net, because it can be below zero and
   must be shown that way. Platforms are never blended into one
   number.

   The same sum is used for one post, from its own Follows and Views.
   ─────────────────────────────────────────────────────────────── */

import { METRIC_SEPARATOR } from './portal';

export const FOLLOW_RATE_PLATFORMS = ['Instagram', 'TikTok', 'Facebook'] as const;
export const FOLLOW_RATE_LABEL = 'Followers per 1K views';

export const followRateName = (platform: string): string =>
  `${platform}${METRIC_SEPARATOR}${FOLLOW_RATE_LABEL}`;

export const isFollowRate = (name: string): boolean =>
  name.endsWith(`${METRIC_SEPARATOR}${FOLLOW_RATE_LABEL}`) || name === FOLLOW_RATE_LABEL;

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** follows ÷ views × 1,000, or null when either is missing or there
 *  were no views to divide by. */
export function perThousand(follows: unknown, views: unknown): number | null {
  const f = num(follows);
  const v = num(views);
  if (f === null || v === null || v <= 0) return null;
  return (f / v) * 1000;
}

/** One post's own numbers, sent only when it has both. */
export interface PostStats { views: number; follows: number }

/** A posted piece's views and follows, or nothing: a card says
 *  nothing about either until both are filled in. */
export function postStats(status: string | null, views: unknown, follows: unknown): { stats?: PostStats } {
  const v = num(views);
  const f = num(follows);
  if (status !== 'Posted' || v === null || f === null || v <= 0) return {};
  return { stats: { views: v, follows: f } };
}

export interface FollowRate {
  platform: string;
  name: string;
  /** Null is a dash: there is something to say about this platform,
   *  but not this number. */
  value: number | null;
  /** Worked out from net follows, because follows was not filled. */
  net: boolean;
}

/** One platform's rate in one snapshot, or null when the snapshot
 *  has neither its views nor a follows figure: no card at all. */
export function followRate(metrics: Record<string, number>, platform: string): FollowRate | null {
  const views = num(metrics[`${platform}${METRIC_SEPARATOR}Views (28d)`]);
  const gross = num(metrics[`${platform}${METRIC_SEPARATOR}Follows (28d)`]);
  const net = num(metrics[`${platform}${METRIC_SEPARATOR}Net Follows (28d)`]);
  if (views === null && gross === null && net === null) return null;
  const follows = gross ?? net;
  return {
    platform,
    name: followRateName(platform),
    value: perThousand(follows, views),
    net: gross === null && net !== null,
  };
}

export const followRates = (metrics: Record<string, number>): FollowRate[] =>
  FOLLOW_RATE_PLATFORMS.map((p) => followRate(metrics, p)).filter((r): r is FollowRate => !!r);

export interface WithFollowRates {
  metrics: Record<string, number>;
  /** Rate names worked out from net follows. */
  rateNet?: string[];
  /** Rate names that are a dash in this snapshot. */
  rateDash?: string[];
}

/** A copy of the snapshot with its rates among its metrics, so they
 *  chart, compare and list like any other. The original is not
 *  touched: Home and the goal tracker read that one. */
export function withFollowRates<T extends { metrics: Record<string, number> }>(snap: T): T & WithFollowRates {
  const metrics = { ...snap.metrics };
  const rateNet: string[] = [];
  const rateDash: string[] = [];
  for (const r of followRates(snap.metrics)) {
    if (r.value === null) rateDash.push(r.name);
    else metrics[r.name] = r.value;
    if (r.net) rateNet.push(r.name);
  }
  return { ...snap, metrics, rateNet, rateDash };
}

/** Two decimals, and a real minus sign: -1.16 reads as a range. */
export function formatFollowRate(value: number): string {
  const text = Math.abs(value).toFixed(2);
  return value < 0 && Number(text) !== 0 ? `\u2212${text}` : text;
}

/* ── sends per 100 views ────────────────────────────────────────
   How often a view turns into someone passing the post on.

       sends ÷ views × 100

   Per platform, per snapshot, from "<Platform> · Shares (28d)", or
   "· Sends (28d)" where a platform calls them that. Worked out, never
   stored, and never blended across platforms. A platform with no
   such number in the snapshot says nothing. */

export const SEND_RATE_PLATFORMS = ['Instagram', 'TikTok', 'Facebook'] as const;
export const SEND_RATE_LABEL = 'Sends per 100 views';

/** sends ÷ views × 100, or null when either is missing or there were
 *  no views to divide by. */
export function perHundred(sends: unknown, views: unknown): number | null {
  const s = num(sends);
  const v = num(views);
  if (s === null || v === null || v <= 0) return null;
  return (s / v) * 100;
}

export interface SendRate { platform: string; value: number }

/** Every platform this snapshot can say a send rate for. */
export function sendRates(metrics: Record<string, number>): SendRate[] {
  const out: SendRate[] = [];
  for (const platform of SEND_RATE_PLATFORMS) {
    const sends = num(metrics[`${platform}${METRIC_SEPARATOR}Sends (28d)`])
      ?? num(metrics[`${platform}${METRIC_SEPARATOR}Shares (28d)`]);
    const value = perHundred(sends, metrics[`${platform}${METRIC_SEPARATOR}Views (28d)`]);
    if (value !== null) out.push({ platform, value });
  }
  return out;
}
