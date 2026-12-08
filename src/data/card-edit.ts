/* ──────────────────────────────────────────────────────────────
   Editing a calendar card from HQ: the rules.

   Three pieces of text and one link, all of them ours to write:

     title   the Item, as HQ shows it
     brief   what the client reads on the card ("Brief")
     notes   ours alone ("Notes"), never sent to a client
     feeds   on a film session, the pieces it is filmed for

   Everything is plain text. Line breaks are kept, because a brief is a
   list more often than a sentence.

   No Notion and no DOM in here, so the endpoint and the tests read the
   same rules.
   ────────────────────────────────────────────────────────────── */

import { METRIC_SEPARATOR } from './portal';

export const CARD_TITLE_MAX = 200;
/** Three of Notion's 2,000-character text runs. */
export const CARD_TEXT_MAX = 6000;
export const CARD_FEEDS_MAX = 20;

export const FILM_SESSION = 'Client film session';

export interface CardEdit {
  title?: string;
  brief?: string;
  notes?: string;
  feeds?: string[];
}

/** One line, trimmed. Undefined when it is not a title. */
export function cleanCardTitle(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const t = raw.replace(/\s+/g, ' ').trim();
  if (!t || t.length > CARD_TITLE_MAX) return undefined;
  return t;
}

/** Many lines, kept as lines. Empty is allowed: it clears the field. */
export function cleanCardText(raw: unknown): string | undefined {
  if (raw === null) return '';
  if (typeof raw !== 'string') return undefined;
  const t = raw.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (t.length > CARD_TEXT_MAX) return undefined;
  return t;
}

const PAGE_ID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;
const bare = (id: string) => id.replace(/-/g, '').toLowerCase();

/** A list of page ids, each once. Undefined when it is anything else. */
export function cleanCardFeeds(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw) || raw.length > CARD_FEEDS_MAX) return undefined;
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id !== 'string' || !PAGE_ID.test(id)) return undefined;
    if (!out.some((x) => bare(x) === bare(id))) out.push(id);
  }
  return out;
}

/**
 * A request body, read into what it asks for. Null when any field it
 * names is not acceptable, or it names none: a request that is half
 * right is refused whole.
 */
export function readCardEdit(body: Record<string, unknown>): CardEdit | null {
  const out: CardEdit = {};
  if ('title' in body) {
    const v = cleanCardTitle(body.title);
    if (v === undefined) return null;
    out.title = v;
  }
  if ('brief' in body) {
    const v = cleanCardText(body.brief);
    if (v === undefined) return null;
    out.brief = v;
  }
  if ('notes' in body) {
    const v = cleanCardText(body.notes);
    if (v === undefined) return null;
    out.notes = v;
  }
  if ('feeds' in body) {
    const v = cleanCardFeeds(body.feeds);
    if (v === undefined) return null;
    out.feeds = v;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * The Item to store for a title typed in HQ.
 *
 * HQ and the portal show a title with the artist's name taken off the
 * front and "(tentative)" taken out. Both are put back exactly as the
 * row had them, so renaming a moment does not quietly confirm its date
 * or change how it sorts in Notion.
 */
export function storedItemTitle(typed: string, rawWas: string, artist: string): string {
  let out = typed;
  const prefix = `${(artist ?? '').trim()}${METRIC_SEPARATOR}`;
  const was = (rawWas ?? '').trim();
  if (artist && was.toLowerCase().startsWith(prefix.toLowerCase())
    && !out.toLowerCase().startsWith(prefix.toLowerCase())) {
    out = `${was.slice(0, prefix.length)}${out}`;
  }
  if (/\(tentative\)/i.test(was) && !/\(tentative\)/i.test(out)) out = `${out} (tentative)`;
  return out;
}

/** Text as Notion takes it: runs of at most 2,000 characters. */
export function richRuns(text: string): Array<{ text: { content: string } }> {
  const out: Array<{ text: { content: string } }> = [];
  for (let i = 0; i < text.length; i += 2000) out.push({ text: { content: text.slice(i, i + 2000) } });
  return out;
}

/** What changed between two lists of ids. */
export function feedsDiff(was: readonly string[], now: readonly string[]): { added: string[]; removed: string[] } {
  const has = (list: readonly string[], id: string) => list.some((x) => bare(x) === bare(id));
  return {
    added: now.filter((id) => !has(was, id)),
    removed: was.filter((id) => !has(now, id)),
  };
}

/* ── "Feeds: piece · posts date" ──────────────────────────────── */

export interface FedPiece { id: string; title: string; postDate: string | null }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Sound design breakdown · posts Dec 15", or without a date,
 *  "… · no post date yet". */
export function fedLine(p: { title: string; postDate: string | null }): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(p.postDate ?? '');
  const when = m ? `posts ${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}` : 'no post date yet';
  return `${p.title || 'Untitled'}${METRIC_SEPARATOR}${when}`;
}

/** The pieces a card feeds, looked up in the pieces this screen has.
 *  One it cannot see (hidden from a client, or out of range) is left
 *  out rather than shown as a blank. */
export function fedPieces<T extends FedPiece>(feeds: readonly string[] | undefined, pieces: readonly T[]): T[] {
  if (!feeds?.length) return [];
  const out: T[] = [];
  for (const id of feeds) {
    const hit = pieces.find((p) => bare(p.id) === bare(id));
    if (hit) out.push(hit);
  }
  return out.sort((a, b) => (a.postDate ?? '9999').localeCompare(b.postDate ?? '9999'));
}
