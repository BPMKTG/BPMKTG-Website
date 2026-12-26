// ─────────────────────────────────────────────────────────────
// Client portal: the Content Pipeline.
//
// This is the first part of the portal a client can WRITE to, so it
// carries two whitelists rather than one:
//
//   CONTENT_FIELDS       what may be read OUT of Notion
//   CLIENT_EDITABLE      what may be written IN
//
// The second one is the load-bearing list. A browser can send any JSON
// it likes to the write endpoint, so the server decides what a client
// is allowed to change, never the request. Everything not named below
// is dropped silently: Edit Link, Posted By, Source and Hide from
// Client are ours, and a client editing "Hide from Client" could hand
// themselves rows we deliberately kept back.
//
// Nothing here talks to Notion or reads a secret.
// ─────────────────────────────────────────────────────────────

import type { PostStats } from './follow-rate';
import { parseNotionDate, type MomentRef } from './portal';
import type { ItemPreview } from './preview';
import type { SlideView } from './slides';

/* ── read whitelist ───────────────────────────────────────────── */

export const CONTENT_FIELDS = [
  'Content',
  'Status',
  'Bucket',
  'Format',
  'Source',
  'Film By',
  'Post Date',
  'Posted By',
  'Platforms',
  'Campaign',
  'Shoot Code',
  'On-Screen Text',
  'Caption',
  'Notes',
  'Feedback',
  'Footage Link',
  'Edit Link',
  'Post Link',
  'Media',
] as const;

/** A tripwire, the same as the other databases have. `Hide from Client`
 *  decides whether a row ships at all, so it must never ship WITH it:
 *  a client who can see the flag can see which rows we held back. */
export const CONTENT_NEVER_SEND = ['Hide from Client', 'Last Edited By', 'Client'] as const;

/* ── statuses ─────────────────────────────────────────────────── */

export const CONTENT_STATUSES = [
  'Idea', 'Planned', 'Filmed', 'Footage In', 'Editing',
  'Ready for Review', 'Approved', 'Scheduled', 'Posted', 'Skipped',
] as const;

export type ContentStatus = typeof CONTENT_STATUSES[number];

/**
 * Where a client may move a card that is OURS to post, and nowhere
 * else. A row the client posts is theirs end to end and never reaches
 * this table; see canClientMove.
 *
 * It is short on purpose. On our work the client has exactly two
 * things to say: "that cut is fine" or "change it". Everything else on
 * the row describes work on our side, and a client announcing it would
 * be telling us something had happened that had not. The film tick is
 * the one further move, and it is conditional on the card being one
 * they film, so it lives in canClientMove rather than here.
 */
export const CLIENT_STATUS_MOVES: Record<ContentStatus, ContentStatus[]> = {
  'Idea':             [],
  'Planned':          [],
  'Filmed':           [],
  'Footage In':       [],
  'Editing':          [],
  'Ready for Review': ['Approved', 'Editing'],
  'Approved':         [],
  'Scheduled':        [],
  'Posted':           [],
  'Skipped':          [],
};

/* ── who makes it ─────────────────────────────────────────────── */

export const CONTENT_SOURCES = ['Client Films', 'Show Media', 'Flyer / Graphic'] as const;
export type ContentSource = typeof CONTENT_SOURCES[number];

/** The client has to point a camera at themselves for this one. */
export function clientFilms(source: string | null): boolean {
  return source === 'Client Films';
}

/* ── what it is ───────────────────────────────────────────────── */

export const CONTENT_MEDIA = ['Video', 'Photo', 'Carousel', 'Graphic', 'Story'] as const;
export type ContentMedia = typeof CONTENT_MEDIA[number];

/** Media that is put together at a desk. Nobody films a flyer, so a
 *  card of one of these never says "film" whatever its Source says:
 *  every row a client adds is stamped Client Films, including the
 *  carousel they plan to assemble from photos they already have. */
const NEVER_FILMED: readonly string[] = ['Graphic', 'Photo', 'Carousel'];

/** Does making this piece start with a camera pointed at the client? */
export function isFilmJob(item: { source: string | null; media?: string | null }): boolean {
  return clientFilms(item.source) && !NEVER_FILMED.includes(item.media ?? '');
}

/* ── where it came from, and whether it counts ────────────────── */

/**
 * Derived, never stored. A row is part of a campaign when it is linked
 * to a moment; otherwise it is an idea while it is still only that, and
 * a standalone piece once it is moving.
 */
export type ContentOrigin = 'campaign' | 'idea' | 'standalone';

export function originOf(item: { campaign: readonly string[]; status: string | null }): ContentOrigin {
  if (item.campaign.length) return 'campaign';
  return item.status === 'Idea' ? 'idea' : 'standalone';
}

/**
 * Does this row count toward what we owe the client this month?
 *
 * Ours to post, not dropped, and dated. A client posting ten things
 * themselves discharges nothing we promised, and a piece with no date
 * is not in any month yet. One row is one deliverable however many
 * platforms it goes out on.
 */
export function countsToward(item: {
  postedBy?: string | null; status: string | null; postDate: string | null;
}): boolean {
  return item.postedBy === 'Blueprint' && item.status !== 'Skipped' && !!item.postDate;
}

/** What the toast says when a client tries to drag one of ours. */
export const DRAG_BLOCKED = 'Blueprint moves this one';

/**
 * The three words a client uses for where something is, as opposed to
 * the ten Notion statuses behind them. The calendar filters on this,
 * and it lives here so it cannot drift from CONTENT_STATUSES above.
 */
export type ContentPhase = 'planned' | 'progress' | 'posted';

export function contentPhase(status: string | null): ContentPhase | null {
  switch (status) {
    case 'Idea':
    case 'Planned':          return 'planned';
    case 'Filmed':
    case 'Footage In':
    case 'Editing':
    case 'Ready for Review':
    case 'Approved':
    case 'Scheduled':        return 'progress';
    case 'Posted':           return 'posted';
    default:                 return null;   // Skipped, anything unknown
  }
}

export function isContentStatus(v: unknown): v is ContentStatus {
  return typeof v === 'string' && (CONTENT_STATUSES as readonly string[]).includes(v);
}

/** The two things about a card, beyond the status it is in, that can
 *  widen what a client may do with it. */
export interface MoveWho {
  /** Posted By. A client who posts it owns the whole row. */
  postedBy?: string | null;
  /** Source. Only a card the client films can come back out of Filmed. */
  source?: string | null;
}

/** Which side of the Content tab a row lives on. Exactly one.
 *
 *  My Content is what the client posts themselves and has tied to no
 *  campaign. Everything else is the campaign side: a row linked to a
 *  campaign whoever posts it, and anything of ours with no campaign,
 *  which sits there in a lane of its own (see campaignLanes). A row
 *  with nobody named as posting it is not the client's either: an
 *  unanswered question gets the tighter side, never the looser one. */
export type ContentSide = 'own' | 'campaign';

export function contentSide(item: {
  campaign: readonly string[]; postedBy?: string | null;
}): ContentSide {
  return item.postedBy === 'Client' && !item.campaign.length ? 'own' : 'campaign';
}

/** Is this row the client's to do with as they like? Only if they are
 *  the one posting it. A piece of ours is ours with or without a
 *  campaign around it. */
export function clientOwns(who: MoveWho): boolean {
  return who.postedBy === 'Client';
}

/** May a client move this card from `from` to `to`? Staying put is
 *  always fine, which is what a save that touches other fields does.
 *
 *  Three things a client may do, and the server holds them to it:
 *    - anything at all on a row that is theirs, which is one they post;
 *    - answer a cut that is waiting on them, yes or no;
 *    - tick "filmed" on a card they film, and untick it.
 *  Everything else is ours, and is answered with DRAG_BLOCKED. */
export function canClientMove(from: string | null, to: string, who: MoveWho = {}): boolean {
  if (!isContentStatus(to)) return false;
  if (from === to) return true;
  if (clientOwns(who)) return true;
  // A row that does not exist yet: the quick-add form, which only ever
  // makes an idea or a planned card.
  if (!isContentStatus(from)) return to === 'Idea' || to === 'Planned';
  if (CLIENT_STATUS_MOVES[from].includes(to)) return true;
  // The film tick. Only on a card they film: on ours, Filmed is a fact
  // we recorded, and a client setting it would be inventing footage.
  if (clientFilms(who.source)) {
    if (from === 'Planned' && to === 'Filmed') return true;
    if (from === 'Filmed' && (to === 'Planned' || to === 'Footage In')) return true;
  }
  return false;
}

/* ── write whitelist ──────────────────────────────────────────── */

/** The shape a client sends. Every key is optional; absent means
 *  "leave it alone", which is what a field-at-a-time autosave needs. */
export interface ContentPatch {
  title?: string | null;
  status?: string | null;
  bucket?: string | null;
  format?: string[];
  filmBy?: string | null;
  postDate?: string | null;
  platforms?: string[];
  campaign?: string[];
  shootCode?: string | null;
  onScreenText?: string | null;
  caption?: string | null;
  notes?: string | null;
  feedback?: string | null;
  footageLink?: string | null;
  postLink?: string | null;
  media?: string | null;
}

/** patch key -> Notion property name. The ONLY properties a client
 *  write may ever touch; `Last Edited By` is added by the server. */
export const CLIENT_EDITABLE: Record<keyof ContentPatch, string> = {
  title:        'Content',
  status:       'Status',
  bucket:       'Bucket',
  format:       'Format',
  filmBy:       'Film By',
  postDate:     'Post Date',
  platforms:    'Platforms',
  campaign:     'Campaign',
  shootCode:    'Shoot Code',
  onScreenText: 'On-Screen Text',
  caption:      'Caption',
  notes:        'Notes',
  feedback:     'Feedback',
  footageLink:  'Footage Link',
  postLink:     'Post Link',
  // What the piece is. Writable so "Plan it" can say an idea is a
  // carousel rather than a video, and held to rows the client owns:
  // Media on one of ours feeds the month's breakdown, and that is not
  // theirs to recount. The server makes that distinction, not this map.
  media:        'Media',
};

/** Properties a client may read but never write. Named so a test can
 *  assert the two lists stay disjoint. */
export const CLIENT_READ_ONLY = ['Edit Link', 'Posted By', 'Source', 'Hide from Client'] as const;

export const MAX_TITLE = 200;
export const MAX_TEXT = 2000;

/* ── validation ───────────────────────────────────────────────── */

/** Trimmed, length-capped, empty-means-clear. */
export function cleanPatchText(v: unknown, max: number): string | null | undefined {
  if (v === null) return null;
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  if (!s) return null;
  return s.slice(0, max);
}

/**
 * A link we are willing to store and later render as an anchor.
 *
 * http and https only. A `javascript:` URL in Post Link would be
 * written by one client and clicked by us in the Notion row.
 */
export function cleanPatchUrl(v: unknown): string | null | undefined {
  if (v === null) return null;
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  if (!s) return null;
  if (s.length > MAX_TEXT) return undefined;
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** A plain YYYY-MM-DD, or null to clear it. Notion accepts more, but
 *  the portal only ever sets whole days, and narrower is safer. */
export function cleanPatchDate(v: unknown): string | null | undefined {
  if (v === null) return null;
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return undefined;
  return Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? undefined : s;
}

/** One of the options the schema actually has. A select value Notion
 *  does not know would either error or silently create an option. */
export function cleanPatchSelect(v: unknown, options: readonly string[]): string | null | undefined {
  if (v === null) return null;
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  if (!s) return null;
  return options.includes(s) ? s : undefined;
}

export function cleanPatchMulti(v: unknown, options: readonly string[]): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: string[] = [];
  for (const x of v) {
    if (typeof x === 'string' && options.includes(x) && !out.includes(x)) out.push(x);
  }
  return out;
}

/** Relation ids, kept only when they are moments this client can see.
 *  An id from another client's calendar is dropped, not rejected: the
 *  rest of the save is still legitimate. */
export function cleanPatchRelation(v: unknown, allowed: readonly string[]): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const ok = new Set(allowed.map(normaliseId));
  const out: string[] = [];
  for (const x of v) {
    if (typeof x !== 'string') continue;
    const id = normaliseId(x);
    if (ok.has(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Notion ids travel both dashed and undashed. Compared one way. */
export function normaliseId(id: string): string {
  return id.replace(/-/g, '').toLowerCase();
}

/* ── previewing the cut ───────────────────────────────────────── */

/**
 * How an Edit Link can be shown inside the drawer, or null when the
 * honest answer is "open it in a new tab".
 *
 * Only shapes we can name are embedded. A link is typed into Notion by
 * hand, so this recognises a handful of hosts by their own URL shapes
 * and builds the embed address itself, rather than putting whatever
 * was pasted into a frame. Anything else stays a link.
 */
export interface EditPreview { kind: 'video' | 'image' | 'frame'; src: string }

export function editPreview(raw: string | null | undefined): EditPreview | null {
  let u: URL;
  try { u = new URL(String(raw ?? '')); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.replace(/^www\./, '').toLowerCase();
  const path = u.pathname;

  if (/\.(mp4|webm|mov|m4v)$/i.test(path)) return { kind: 'video', src: u.toString() };
  if (/\.(jpe?g|png|webp|gif|avif)$/i.test(path)) return { kind: 'image', src: u.toString() };

  // Drive is never framed. Google's player only plays for someone
  // signed in to Google with access, in a browser that lets Google
  // see that from inside a frame, and an iPhone does not. A Drive
  // file is shown from our own copy instead: see src/data/preview.ts.
  if (host === 'drive.google.com' || host === 'docs.google.com') return null;
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') {
    const id = host === 'youtu.be' ? path.slice(1)
      : path === '/watch' ? u.searchParams.get('v')
      : /^\/shorts\/([\w-]+)/.exec(path)?.[1];
    if (id && /^[\w-]{6,20}$/.test(id)) {
      return { kind: 'frame', src: `https://www.youtube-nocookie.com/embed/${id}` };
    }
    return null;
  }
  if (host === 'vimeo.com') {
    const id = /^\/(\d{5,12})$/.exec(path)?.[1];
    return id ? { kind: 'frame', src: `https://player.vimeo.com/video/${id}` } : null;
  }
  return null;
}

/* ── the feedback thread ──────────────────────────────────────── */

/**
 * Feedback is one text field in Notion, and a review is a
 * conversation. Rather than a second database for five lines of back
 * and forth, each note is stored as a stamped line:
 *
 *     [2026-11-13 · Client] Cut the intro, the logo sits too long.
 *     [2026-11-14 · Blueprint] New cut is up.
 *
 * which still reads as plain notes to anyone looking at the row in
 * Notion. The stamp is written by the server from the signed session,
 * never by the request, so a note cannot claim to be from someone
 * else. Text typed into the field by hand, before any of this, is
 * kept and shown as one undated note.
 */
export interface FeedbackEntry {
  who: 'Client' | 'Blueprint' | null;
  day: string | null;
  text: string;
}

const FEEDBACK_STAMP = /^\[(\d{4}-\d{2}-\d{2}) · (Client|Blueprint)\] ?/;

export function parseFeedback(raw: string | null | undefined): FeedbackEntry[] {
  const out: FeedbackEntry[] = [];
  let open: FeedbackEntry | null = null;
  for (const line of String(raw ?? '').split('\n')) {
    const m = FEEDBACK_STAMP.exec(line);
    if (m) {
      open = { who: m[2] as 'Client' | 'Blueprint', day: m[1], text: line.slice(m[0].length) };
      out.push(open);
    } else if (open) {
      open.text += `\n${line}`;
    } else if (line.trim()) {
      open = { who: null, day: null, text: line };
      out.push(open);
    }
  }
  return out.map((e) => ({ ...e, text: e.text.trim() })).filter((e) => e.text);
}

/** The newest note, which is what a card has room for. */
export function latestFeedback(raw: string | null | undefined): FeedbackEntry | null {
  const all = parseFeedback(raw);
  return all.length ? all[all.length - 1] : null;
}

/**
 * The field with one more note on the end.
 *
 * Notion caps what we store at MAX_TEXT. When the thread outgrows it
 * the oldest notes go first: the note that matters is the one somebody
 * has not acted on yet, and that is never the oldest.
 */
export function appendFeedback(
  raw: string | null | undefined,
  who: 'Client' | 'Blueprint',
  day: string,
  text: string,
): string {
  const note = text.trim();
  if (!note) return String(raw ?? '');
  const lines = parseFeedback(raw).map((e) =>
    e.who && e.day ? `[${e.day} · ${e.who}] ${e.text}` : e.text);
  lines.push(`[${day} · ${who}] ${note}`);
  while (lines.length > 1 && lines.join('\n').length > MAX_TEXT) lines.shift();
  return lines.join('\n').slice(-MAX_TEXT);
}

/* ── shapes the browser receives ──────────────────────────────── */

export interface PortalOption {
  name: string;
  /** The Notion colour name, mapped to a portal token in CSS. */
  color: string;
}

export interface PortalContentItem {
  id: string;
  title: string;
  status: string | null;
  bucket: string | null;
  format: string[];
  source: string | null;
  filmBy: string | null;
  postDate: string | null;
  postedBy: string | null;
  platforms: string[];
  campaign: string[];
  shootCode: string | null;
  onScreenText: string | null;
  caption: string | null;
  notes: string | null;
  feedback: string | null;
  footageLink: string | null;
  editLink: string | null;
  postLink: string | null;
  /** Video, Photo, Carousel, Graphic or Story. Null on a row nobody
   *  has classified, which reads as a video everywhere it matters. */
  media: string | null;
  /** Our own copy of the file behind a Drive Edit Link. Present only
   *  when the Edit Link is a Drive file, so a card with no such link
   *  is sent exactly as it always was. */
  preview?: ItemPreview;
  /** This item has a slide list: it is a carousel or a story sequence
   *  made of several files. Read from Notion, and all it says is that
   *  there is a list to ask for. See src/data/slides.ts. */
  /** Views and follows on the post itself. Only on a posted piece
   *  that has both. */
  stats?: PostStats;
  multi?: true;
  /** The slides, in order. Present only on an item that has some. */
  slides?: SlideView[];
  /** The Drive folder the slides were matched to, as a link. For us
   *  only: it is never put on what a client is sent. */
  slidesFolder?: string;
}

/** The option lists, read from the Notion schema rather than hardcoded,
 *  so a bucket added in Notion appears in the portal without a deploy. */
export interface PortalContentSchema {
  bucket: PortalOption[];
  format: PortalOption[];
  platforms: PortalOption[];
  status: PortalOption[];
  media: PortalOption[];
  /** The buckets are this client's own: the list is the ones their
   *  rows use, and they may name a new one. Absent for a client who
   *  picks from the shared list, which is every artist. */
  ownBuckets?: boolean;
}

/** As long as a bucket's name may be. */
export const MAX_BUCKET_NAME = 40;

/**
 * A bucket a client named themselves: null to clear it, the name to
 * set it, undefined when it is not a usable name.
 *
 * One line, no commas (Notion will not take one in a select option),
 * and short enough to be a column heading.
 */
export function cleanBucketName(v: unknown): string | null | undefined {
  if (v === null || v === '') return null;
  if (typeof v !== 'string') return undefined;
  const name = v.replace(/\s+/g, ' ').trim();
  if (!name) return null;
  if (name.length > MAX_BUCKET_NAME || name.includes(',')) return undefined;
  return name;
}

/**
 * A client's own buckets: the options their rows actually use, in the
 * order Notion lists them, with Notion's colours.
 *
 * The Bucket select is one list for every client, and it holds one
 * artist's vocabulary. A client with their own buckets is shown only
 * theirs, so nobody else's ever appears on their board.
 */
export function ownBuckets(
  options: readonly PortalOption[], rows: readonly { bucket: string | null }[],
): PortalOption[] {
  const used = new Set(rows.map((r) => r.bucket).filter((b): b is string => !!b));
  return options.filter((o) => used.has(o.name));
}

/* ── pipeline stages ──────────────────────────────────────────── */

/**
 * Five stages, the same five for every kind of piece.
 *
 * The board used to have eight columns, three of them the one status
 * Planned split by who made the thing, and it read as a film schedule
 * with graphics bolted on. A flyer has no "to film" and no "filmed".
 * What every piece does have is: someone is planning it, someone is
 * making it, someone is checking it, it is ready, it is out. Whose move
 * it is inside a stage is said on the card (see nextMove), not by the
 * column.
 */
export type Stage = 'plan' | 'make' | 'review' | 'ready' | 'posted';

export const STAGE_ORDER: Stage[] = ['plan', 'make', 'review', 'ready', 'posted'];

export const STAGE_TITLE: Record<Stage, string> = {
  plan:   'Plan',
  make:   'Make',
  review: 'Review',
  ready:  'Ready',
  posted: 'Posted',
};

/** The Notion statuses each stage holds, first one first. */
export const STAGE_STATUSES: Record<Stage, ContentStatus[]> = {
  plan:   ['Planned'],
  make:   ['Filmed', 'Footage In', 'Editing'],
  review: ['Ready for Review'],
  ready:  ['Approved', 'Scheduled'],
  posted: ['Posted'],
};

/**
 * Which column a card sits in, or null when it is not on the board.
 *
 * An idea is not on the board: it lives in Ideas until someone plans
 * it. A skipped card is nowhere. This is status and nothing else; how
 * much Posted history a view shows is the view's business
 * (see postedRecently).
 */
export function stageOf(item: { status: string | null }): Stage | null {
  for (const stage of STAGE_ORDER) {
    if ((STAGE_STATUSES[stage] as readonly string[]).includes(item.status ?? '')) return stage;
  }
  return null;
}

/** Days of Posted history a board keeps when nobody has asked for a
 *  particular month. Sean alone has more than a hundred posts behind
 *  him, and a column of all of them buries the five that are moving. */
export const POSTED_WINDOW_DAYS = 30;

export function postedRecently(item: { postDate: string | null }, now: Date = new Date()): boolean {
  const d = parseNotionDate(item.postDate);
  if (!d) return true;
  return (now.getTime() - d.getTime()) / 86_400_000 <= POSTED_WINDOW_DAYS;
}

/**
 * The status a drop into this column writes.
 *
 * A column's first status, with two exceptions the board is built
 * around. Make writes Editing, because one of us dragging a card into
 * Make means work has started, not that footage has appeared. Ready
 * writes Approved, which happens to be its first status anyway and is
 * named so nobody "fixes" it to Scheduled.
 *
 * The client's Make is different on one kind of card. The only way
 * work starts on a piece they film is that they filmed it, so their
 * drop there is the film tick: Filmed, not Editing.
 */
export function dropStatus(
  item: { source: string | null; media?: string | null },
  stage: Stage,
  role: 'client' | 'admin' = 'admin',
): ContentStatus {
  switch (stage) {
    case 'plan':   return 'Planned';
    case 'make':   return role === 'client' && isFilmJob(item) ? 'Filmed' : 'Editing';
    case 'review': return 'Ready for Review';
    case 'ready':  return 'Approved';
    case 'posted': return 'Posted';
  }
}

/**
 * May this viewer drop this card in this column?
 *
 * One function for both surfaces. An admin may move any card to any
 * column, which is the whole point of the HQ board; a client is held
 * to canClientMove. The portal asks this to decide what to dim, and
 * the server asks the same question again before it writes, because a
 * dimmed column is a courtesy and not a lock.
 */
export function canDrop(
  item: {
    status: string | null; source: string | null; postedBy: string | null;
    media?: string | null; campaign?: readonly string[];
  },
  stage: Stage,
  role: 'client' | 'admin',
): boolean {
  if (role === 'admin') return true;
  const to = dropStatus(item, stage, 'client');
  return canClientMove(item.status, to, whoOf(item));
}

/** A card, as the two facts canClientMove asks about it. One place
 *  builds this, so the board, the drawer and the server cannot each
 *  remember a different subset. */
export function whoOf(item: { postedBy: string | null; source: string | null }): MoveWho {
  return { postedBy: item.postedBy, source: item.source };
}

/* ── the next move ────────────────────────────────────────────── */

export type Waiting = 'Blueprint' | 'Client';

export interface NextMove {
  /** One line, in the voice of whoever is reading. */
  text: string;
  /** Whose move it is, or null once there is nothing left to do. The
   *  "Waiting on" filter is this and nothing else. */
  waiting: Waiting | null;
}

/** Who the client is to the reader: their name in HQ, "You" to them. */
export interface Voice { name: string; you?: boolean }

const MONTHS_3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Nov 13" from a Notion day, read as the day it says and not shifted
 *  by whatever timezone the reader is in. */
export function shortDay(iso: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  if (!m) return '';
  return `${MONTHS_3[Number(m[2]) - 1] ?? ''} ${Number(m[3])}`.trim();
}

/** What we are doing to a piece while it is in the edit, by what it is. */
function makingVerb(media: string | null | undefined): string {
  if (media === 'Graphic' || media === 'Story') return 'designing';
  if (media === 'Photo' || media === 'Carousel') return 'selecting';
  return 'editing';
}

/**
 * The one line on a card that says what happens next and who does it.
 *
 * Derived from Media, Source and Status, so it cannot drift from the
 * row the way a typed "next step" would. Film By appears in exactly one
 * of these lines, the one where the client has a camera job, and
 * nowhere else on the card.
 */
export function nextMove(
  item: {
    status: string | null; source: string | null; media?: string | null;
    filmBy: string | null; postDate: string | null; postedBy?: string | null;
  },
  voice: Voice,
): NextMove | null {
  const them = voice.you ? 'You' : voice.name;
  const posts = shortDay(item.postDate);
  switch (item.status) {
    case 'Planned': {
      if (isFilmJob(item)) {
        const by = shortDay(item.filmBy);
        const verb = voice.you ? 'film' : 'films';
        return { text: by ? `${them} ${verb} by ${by}` : `${them} ${verb} this one`, waiting: 'Client' };
      }
      // A piece the client is putting together themselves and posting
      // themselves is not something we are making, whatever its media.
      const theirs = item.postedBy === 'Client' && clientFilms(item.source);
      const maker = theirs ? them : 'Blueprint';
      return {
        text: posts ? `${maker} making · posts ${posts}` : `${maker} making`,
        waiting: theirs ? 'Client' : 'Blueprint',
      };
    }
    case 'Filmed':
    case 'Footage In':
      return { text: 'Blueprint to edit', waiting: 'Blueprint' };
    case 'Editing':
      return { text: `Blueprint ${makingVerb(item.media)}`, waiting: 'Blueprint' };
    case 'Ready for Review':
      return { text: voice.you ? 'Yours to approve' : `${them} to approve`, waiting: 'Client' };
    case 'Approved':
    case 'Scheduled':
      return {
        text: posts ? `Posts ${posts}` : 'Ready to post',
        waiting: item.postedBy === 'Client' ? 'Client' : 'Blueprint',
      };
    case 'Posted':
      return { text: posts ? `Posted ${posts}` : 'Posted', waiting: null };
    default:
      return null;   // Idea, Skipped, anything unknown
  }
}

/** What the client's two review buttons mean. Kept here so the button
 *  and the server agree on which status each one lands on. */
export type ReviewAction = 'approve' | 'changes';
export const REVIEW_TARGET: Record<ReviewAction, ContentStatus> = {
  approve: 'Approved',
  changes: 'Editing',
};
export const REVIEW_LABEL: Record<ReviewAction, string> = {
  approve: 'Approve',
  changes: 'Request changes',
};

/* ── filters ──────────────────────────────────────────────────── */

/** What the Content tab can be narrowed by. Empty string means "any",
 *  so a saved set of filters is five short strings. */
export interface ContentFilters {
  media: string;
  /** 'Blueprint' or 'Client': whose move the card's next-move line
   *  says it is. Not stored anywhere; it is the line. */
  waiting: string;
  postedBy: string;
  /** A moment id. */
  moment: string;
  /** 'YYYY-MM', by Post Date. */
  month: string;
  search: string;
}

export const NO_FILTERS: ContentFilters = {
  media: '', waiting: '', postedBy: '', moment: '', month: '', search: '',
};

export function isFiltering(f: ContentFilters): boolean {
  return !!(f.media || f.waiting || f.postedBy || f.moment || f.month || f.search.trim());
}

export function matchesFilters(
  item: PortalContentItem,
  f: ContentFilters,
  ctx: { voice: Voice; momentId: string | null },
): boolean {
  if (f.media && (item.media ?? 'Video') !== f.media) return false;
  if (f.waiting && nextMove(item, ctx.voice)?.waiting !== f.waiting) return false;
  if (f.postedBy && item.postedBy !== f.postedBy) return false;
  if (f.moment && normaliseId(ctx.momentId ?? '') !== normaliseId(f.moment)) return false;
  if (f.month && (item.postDate ?? '').slice(0, 7) !== f.month) return false;
  const needle = f.search.trim().toLowerCase();
  if (needle && !item.title.toLowerCase().includes(needle)
      && !(item.shootCode ?? '').toLowerCase().includes(needle)) return false;
  return true;
}

const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

/** "November 2026" from "2026-11". */
export function monthLabel(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return ym;
  return `${MONTHS_FULL[Number(m[2]) - 1] ?? ''} ${m[1]}`.trim();
}

/** The months these rows post in, oldest first, for a picker. */
export function postMonths(items: readonly { postDate: string | null }[]): string[] {
  const out = new Set<string>();
  for (const c of items) {
    const ym = (c.postDate ?? '').slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(ym)) out.add(ym);
  }
  return [...out].sort();
}

/* ── campaigns, as lanes ──────────────────────────────────────── */

export interface CampaignLane<T> {
  /** Null for the lane of cards linked to something this reader
   *  cannot see: still campaign work, with nowhere better to sit. */
  moment: MomentRef | null;
  /** Set on the one lane that is not a campaign at all: our pieces
   *  that belong to none. The value is whose they are, so a page of
   *  several clients gets one such lane each; '' on a single client's
   *  page. Null on every other lane. */
  loose: string | null;
  items: T[];
  /** "x of y posted". Skipped cards are in neither number. */
  posted: number;
  total: number;
}

/** What the lane of our campaign-less pieces is called. */
export const LOOSE_LANE_TITLE = 'Other Blueprint pieces';

/**
 * The campaign side, grouped into lanes: one per moment, and then one
 * for the pieces of ours that are for no moment at all.
 *
 * Soonest first, because the lane you need is the one about to
 * happen: moments still ahead in date order, then the ones behind us
 * most recent first, then anything undated. "Other Blueprint pieces"
 * is always last. It is where a piece made with "Add a piece" on the
 * month counter sits until it is linked to a campaign: ours to post,
 * so held to the same rules as any campaign card, and never mixed in
 * with what the client posts themselves.
 *
 * Rows from the My Content side are passed over, so a caller can hand
 * this everything it has.
 */
export function campaignLanes<T extends {
  status: string | null; campaign: readonly string[]; postedBy?: string | null;
}>(
  items: readonly T[],
  momentOf: (c: T) => MomentRef | null,
  today: string,
  looseOf: (c: T) => string = () => '',
): CampaignLane<T>[] {
  const byId = new Map<string, CampaignLane<T>>();
  for (const c of items) {
    if (contentSide(c) !== 'campaign' || c.status === 'Skipped') continue;
    const loose = c.campaign.length ? null : looseOf(c);
    const m = loose === null ? momentOf(c) : null;
    const key = loose !== null ? `loose:${loose}` : m ? normaliseId(m.id) : '';
    let lane = byId.get(key);
    if (!lane) { lane = { moment: m, loose, items: [], posted: 0, total: 0 }; byId.set(key, lane); }
    lane.items.push(c);
    lane.total++;
    if (c.status === 'Posted') lane.posted++;
  }
  const day = (l: CampaignLane<T>) => (l.moment?.date ?? '').slice(0, 10);
  const rank = (l: CampaignLane<T>) =>
    l.loose !== null ? 4 : !l.moment ? 3 : !day(l) ? 2 : day(l) >= today ? 0 : 1;
  return [...byId.values()].sort((a, b) => {
    const ra = rank(a), rb = rank(b);
    if (ra !== rb) return ra - rb;
    if (ra === 0) return day(a).localeCompare(day(b));
    if (ra === 1) return day(b).localeCompare(day(a));
    if (ra === 4) return (a.loose ?? '').localeCompare(b.loose ?? '');
    return (a.moment?.title ?? '').localeCompare(b.moment?.title ?? '');
  });
}

/* ── the month counter ────────────────────────────────────────── */

/** What a month should hold. A tier is sold as fifteen to twenty-five
 *  of our posts a month; fewer is a plan with holes in it and more is
 *  work nobody is paying for. */
export const MONTH_MIN = 15;
export const MONTH_CAP = 25;

export interface MonthRow<T> {
  /** Its number in the month, from 1, in posting order. */
  n: number;
  item: T;
  /** Numbered past the cap: real, dated, and one too many. */
  overCap: boolean;
}

export interface MonthCount<T> {
  ym: string;
  label: string;
  /** Every piece that counts this month, posted or not. */
  planned: number;
  posted: number;
  /** Media and how many, most first. An unclassified row is a video. */
  byMedia: Array<{ media: string; n: number }>;
  rows: MonthRow<T>[];
  state: 'under' | 'ok' | 'over';
  /** How many short of the minimum, or past the cap. Zero otherwise. */
  short: number;
  over: number;
}

/**
 * What gets us to twenty-five: every piece that counts toward one
 * month, numbered in the order it goes out.
 *
 * One row is one deliverable. A piece crossposted to four platforms is
 * still one piece, so Platforms is not looked at.
 */
export function monthCount<T extends {
  title: string; status: string | null; postDate: string | null;
  postedBy?: string | null; media?: string | null;
}>(items: readonly T[], ym: string): MonthCount<T> {
  const mine = items
    .filter((c) => countsToward(c) && c.postDate!.slice(0, 7) === ym)
    .sort((a, b) => a.postDate!.localeCompare(b.postDate!) || a.title.localeCompare(b.title));
  const tally = new Map<string, number>();
  for (const c of mine) {
    const m = c.media ?? 'Video';
    tally.set(m, (tally.get(m) ?? 0) + 1);
  }
  const order = (m: string) => {
    const i = (CONTENT_MEDIA as readonly string[]).indexOf(m);
    return i === -1 ? 99 : i;
  };
  const planned = mine.length;
  return {
    ym,
    label: monthLabel(ym),
    planned,
    posted: mine.filter((c) => c.status === 'Posted').length,
    byMedia: [...tally].map(([media, n]) => ({ media, n }))
      .sort((a, b) => b.n - a.n || order(a.media) - order(b.media)),
    rows: mine.map((item, i) => ({ n: i + 1, item, overCap: i + 1 > MONTH_CAP })),
    state: planned < MONTH_MIN ? 'under' : planned > MONTH_CAP ? 'over' : 'ok',
    short: Math.max(0, MONTH_MIN - planned),
    over: Math.max(0, planned - MONTH_CAP),
  };
}

/** 'YYYY-MM', N months on from another. */
export function shiftMonth(ym: string, by: number): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return ym;
  const t = Number(m[1]) * 12 + (Number(m[2]) - 1) + by;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

/**
 * The months HQ can count whole: last month through two months out.
 *
 * HQ reads a window of content rather than all of it, and a month the
 * window only half covers would be counted wrong and look right. So
 * the window is cut on month boundaries and this is the list of months
 * inside it. The server and the picker both ask here.
 */
export function counterMonths(today: string): string[] {
  const ym = today.slice(0, 7);
  return [-1, 0, 1, 2].map((by) => shiftMonth(ym, by));
}

/** The first and last day of a month, as ISO days. */
export function monthBounds(ym: string): { first: string; last: string } {
  const next = shiftMonth(ym, 1);
  const end = new Date(Date.parse(`${next}-01T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  return { first: `${ym}-01`, last: end };
}

/* ── the client's own pipeline ────────────────────────────────────
   My Content: the board the client had before the rebuild, restored.

   Their own content is a film schedule, and the six columns say so:
   what to film, what is filmed, what is in the edit. The five-stage
   board above is for campaign work, which is every kind of piece; this
   one is for the pieces a client shoots and posts themselves, and it
   keeps the vocabulary they already use. Two boards, two sets of
   rules, and a row is on exactly one of them (see contentSide).

   It used to have two more columns, "Up next" (we are making these)
   and "Your review" (yours to approve). Both were about our work, and
   our work has its own side now, so they are gone. The statuses still
   exist, and a card in one of them is still on the board: see
   ownStageOf.
   ────────────────────────────────────────────────────────────── */

/** What a card says under its title: the only date on it that the
 *  reader can act on. Film By belongs to the client and only appears
 *  on a card they film; everything else is counting down to a post. */
export interface CardDate { label: 'Film by' | 'Posts'; date: string }

/** Statuses where the camera has already rolled, so a Film By on the
 *  card is history rather than something anyone still has to do. */
const SHOT_ALREADY: readonly string[] = ['Filmed', 'Footage In', 'Editing',
  'Ready for Review', 'Approved', 'Scheduled', 'Posted'];

export function cardDate(
  item: {
    source: string | null; filmBy: string | null; postDate: string | null;
    status?: string | null;
  },
): CardDate | null {
  if (clientFilms(item.source) && item.filmBy && !SHOT_ALREADY.includes(item.status ?? '')) {
    return { label: 'Film by', date: item.filmBy };
  }
  if (item.postDate) return { label: 'Posts', date: item.postDate };
  return null;
}

export type OwnStage = 'planned' | 'toFilm' | 'filmed' | 'editing' | 'ready' | 'posted';

export const OWN_STAGE_ORDER: OwnStage[] = ['planned', 'toFilm', 'filmed', 'editing',
  'ready', 'posted'];

export const OWN_STAGE_TITLE: Record<OwnStage, string> = {
  planned: 'Planned',
  toFilm:  'To film',
  filmed:  'Filmed',
  editing: 'In edit',
  ready:   'Ready to post',
  posted:  'Posted',
};

/**
 * Which pipeline column a card sits in, or null when it does not
 * belong in the pipeline at all (an undated idea, a skipped card, a
 * post older than the window).
 */
export function ownStageOf(
  item: {
    status: string | null; filmBy: string | null; postDate: string | null;
    source?: string | null;
  },
  now: Date = new Date(),
): OwnStage | null {
  switch (item.status) {
    // A dated idea is not an idea any more. The Ideas board is the
    // undated well, so without this a card someone gave a date to in
    // Notion while leaving the status alone would appear on no board
    // at all, which is worse than being in the wrong column.
    case 'Idea':
      if (!item.postDate && !item.filmBy) return null;
      return beforeCamera(item);
    case 'Planned':          return beforeCamera(item);
    case 'Filmed':
    case 'Footage In':       return 'filmed';
    // A cut waiting on a yes is still in the edit until it gets one.
    // It has no column of its own here; the "Needs your review" strip
    // above the board is where the client answers it.
    case 'Editing':
    case 'Ready for Review': return 'editing';
    case 'Approved':
    case 'Scheduled':        return 'ready';
    case 'Posted':           return postedRecently(item, now) ? 'posted' : null;
    default: return null;   // Skipped, anything unrecognised
  }
}

/**
 * Which of the two pre-camera columns a card starts in.
 *
 * Both are the same Notion status, Planned. What separates them is
 * Source: a card the client films is in To film, and every other card,
 * whoever makes it or nobody yet, is in Planned. A Film By date does
 * NOT put a card in To film.
 */
function beforeCamera(item: { source?: string | null }): OwnStage {
  return clientFilms(item.source ?? null) ? 'toFilm' : 'planned';
}

/**
 * The status a drop into this column means, or null when this card
 * cannot go in this column at all.
 *
 * ownStageOf is many statuses to one column; this is the one status a
 * drop sets. The two pre-camera columns need the guard: they share
 * the status Planned and differ only by Source, so a drop into the
 * wrong one of them would write Planned and then watch the card
 * reappear exactly where it was. Refusing up front is honest, where a
 * silent bounce looks like a bug.
 */
export function ownDropStatus(item: { source: string | null }, stage: OwnStage): ContentStatus | null {
  switch (stage) {
    case 'toFilm':  return clientFilms(item.source) ? 'Planned' : null;
    case 'planned': return clientFilms(item.source) ? null : 'Planned';
    case 'filmed':  return 'Filmed';
    case 'editing': return 'Editing';
    case 'ready':   return 'Approved';
    case 'posted':  return 'Posted';
  }
}

/** May this viewer drop this card in this column of My Content? */
export function canDropOwn(
  item: { status: string | null; source: string | null; postedBy: string | null; campaign?: readonly string[] },
  stage: OwnStage,
  role: 'client' | 'admin',
): boolean {
  const to = ownDropStatus(item, stage);
  if (!to) return false;
  if (role === 'admin') return true;
  return canClientMove(item.status, to, whoOf(item));
}

/** The Ideas board: his Asana "idea well". Undated, not yet moving. */
export function isOwnIdea(item: { status: string | null; postDate: string | null }): boolean {
  return (item.status === 'Idea' || item.status === 'Planned') && !item.postDate;
}
