// ─────────────────────────────────────────────────────────────
// Client portal: field whitelists and pure shaping.
//
// ONE definition, used by the Pages Functions that query Notion and by
// the tests. Same arrangement as intake.ts, for the same reason: the
// property names have to match the Notion databases character for
// character, and two copies would eventually disagree.
//
// The rule that matters here is the WHITELIST. Every database this
// portal touches holds things a client must never see: their own rate,
// our internal notes, the portal key itself. So nothing is ever copied
// wholesale from a Notion page. A property reaches the browser only
// because it is named below, and a new property added in Notion is
// invisible here until someone adds it on purpose.
//
// Nothing in this file talks to Notion or reads a secret, so it is safe
// to import anywhere and cheap to test.
// ─────────────────────────────────────────────────────────────

import { SHOOTS_EDITS_FLOW, SHOOTS_GRADES_FLOW, momentSpec } from './client-types';

/* ── Clients ──────────────────────────────────────────────────── */

/** Clients properties the browser is allowed to receive. */
export const CLIENT_FIELDS = [
  'Artist',
  'Tier',
  'Stage',
  'Term Start',
  'Term End',
  'Client Announcement',
  'Drive Folder',
  'Content Vault',
  'Roadmap Link',
  'Access Complete',
  '90-Day Goals',
  'Goal Deadline',
  'Goal · Instagram Followers',
  'Goal · Songs at 10K Streams',
  'Goal · Shows per Month',
  // What kind of client this is. Read on the server to pick the type's
  // config; what reaches the browser is the config's id, and only for
  // a client that is not an artist.
  'Client Type',
  // Where they keep their footage. Sent so the portal knows whether
  // it still has to ask; the name of an "Other" service is not sent.
  'Footage Storage',
] as const;

/** Named purely so a test can assert they never appear in output.
 *  The whitelist above is what actually enforces this; this list is a
 *  tripwire, so that deleting a name from CLIENT_FIELDS by accident
 *  fails loudly rather than silently widening what ships. */
export const CLIENT_NEVER_SEND = [
  'Portal Key',
  'Portal Enabled',
  'Portal Emails',
  'Monthly Rate',
  'Full Rate',
  'Notes',
  'Next Action',
  'Next Action Date',
  'Email',
  'Phone',
  'Lead Source',
  'Access Granted',
  'Beta',
  'Genre / Niche',
  'Primary Contact',
  'Contract Signed',
  'Rate Step-Up',
  'Intake Slug',
  // The client's own shared Drive folder. Read server-side for the
  // report cover and never sent to a browser: the portal has no use
  // for it, and a private folder link is not a thing to hand out by
  // accident. See src/server/cover.ts.
  'Client Folder',
] as const;

/* ── Campaign Calendar ────────────────────────────────────────── */

export const CALENDAR_FIELDS = [
  'Item',
  'Kind',
  'Moment Type',
  'Date',
  'Status',
  'Type',
  'Owner',
  'Playbook',
  'Phase',
  'Where',
  'Why It Matters',
  'Venue / City',
  'Ticket or RSVP Link',
  'Moment',
  'Streams to Date',
  'Tickets Sold',
  'Capacity',
  'Flow',
  // How to make it. Written for the client to read: it is on the step
  // they open and on the piece that step delivers.
  'Brief',
  // A step that asks the client to write something down, and what they
  // wrote. The second is the one calendar field a client can type
  // into; see canWriteStepNote.
  'Ask for Notes',
  'Client Notes',
  // A step of ours the client added, waiting for us to confirm it.
  // Sent so their calendar can say so.
  'Pending Blueprint',
  // On a film session, the pieces it is filmed for. Sent as ids, and
  // only the ids of pieces this client can see.
  'Feeds',
] as const;

export const CALENDAR_NEVER_SEND = ['Notes', 'Offset (days)', 'Is Playbook', 'Hide from Client', 'Master Step ID'] as const;

/* ── KPI Snapshots ────────────────────────────────────────────── */

/* Appended to, never reordered: the readers index this list, and
   SNAPSHOT_FIELDS[5] is Published in half a dozen places. */
export const SNAPSHOT_FIELDS = [
  'Date', 'Type', 'Data Source', 'Growth Score (/40)', 'Summary', 'Published',
  'Win', 'Report PDF', 'Published At',
] as const;

export const SNAPSHOT_NEVER_SEND = ['Notes', 'Snapshot'] as const;

/** Numeric columns that are metrics but do not follow "Platform · Metric". */
export const EXTRA_METRICS = ['Email + SMS List', 'Shows This Month', 'Tickets Sold'] as const;

/** Separator Notion uses in metric names: a middle dot, spaced. */
export const METRIC_SEPARATOR = ' · ';

/**
 * Is this KPI property a metric the client may see?
 *
 * Deliberately a rule rather than a fixed list, so a new platform metric
 * added in Notion shows up without a deploy. It is still a whitelist: a
 * name has to look like "Platform · Metric" or be named in EXTRA_METRICS,
 * and the caller only ever offers it number-typed properties. "Notes" is
 * text, and a hypothetical "Monthly Rate" would match neither shape.
 */
export function isMetricProp(name: string): boolean {
  if ((EXTRA_METRICS as readonly string[]).includes(name)) return true;
  return name.includes(METRIC_SEPARATOR);
}

/** Engagement is stored as a decimal (0.042), shown as a percent. */
export function isEngagementMetric(name: string): boolean {
  return name.endsWith(`${METRIC_SEPARATOR}Engagement`);
}

/** 0.042 -> "4.2%". One decimal: engagement rates below 0.1% are noise. */
export function formatEngagement(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

/** The platform half of "Instagram · Followers", or null for the rest. */
export function metricPlatform(name: string): string | null {
  const i = name.indexOf(METRIC_SEPARATOR);
  return i === -1 ? null : name.slice(0, i);
}

/** The metric half of "Instagram · Followers". */
export function metricLabel(name: string): string {
  const i = name.indexOf(METRIC_SEPARATOR);
  return i === -1 ? name : name.slice(i + METRIC_SEPARATOR.length);
}

/* ── Calendar visibility ──────────────────────────────────────── */

export interface VisibilityInput {
  isPlaybook: boolean;
  hideFromClient: boolean;
  kind: string | null;
  type: string | null;
  owner: string | null;
}

/**
 * Does this calendar row belong in the client's portal?
 *
 * Notion filters the query the same way, but this runs again on every
 * row that comes back. A filter is a performance decision; this is the
 * actual rule, and it is the thing the tests point at.
 *
 * Admin steps stay hidden UNLESS the client owns them, because an admin
 * step the client has to do is a to-do, not back-office noise.
 */
export function isVisibleToClient(row: VisibilityInput): boolean {
  if (row.isPlaybook) return false;
  if (row.hideFromClient) return false;
  return row.kind === 'Moment'
    || row.type === 'Content'
    || row.owner === 'Client'
    // Our own work. The client reads it and cannot touch it, which is
    // enforced where it has to be, on the server: canSetStepStatus and
    // canSetStepDate both refuse a step the client does not own. Being
    // able to SEE that we are pitching editorial on Thursday is the
    // point of paying us.
    || (row.owner === 'Blueprint' && row.type === 'Admin');
}

/* ── Title cleanup ────────────────────────────────────────────── */

export interface CleanedTitle {
  title: string;
  tentative: boolean;
}

/**
 * Calendar titles are written for our board, not for the client.
 *
 * They carry an artist prefix ("Sean Comma · Announce the single"),
 * which is pure noise inside that artist's own portal, and a literal
 * "(TENTATIVE)" marker, which belongs in the UI as a tag rather than in
 * the middle of a sentence.
 */
export function cleanItemTitle(raw: string, artist: string): CleanedTitle {
  let title = (raw ?? '').trim();

  const prefix = `${(artist ?? '').trim()}${METRIC_SEPARATOR}`;
  if (artist && title.toLowerCase().startsWith(prefix.toLowerCase())) {
    title = title.slice(prefix.length).trim();
  }

  const tentative = /\(tentative\)/i.test(title);
  if (tentative) {
    title = title.replace(/\s*\(tentative\)\s*/gi, ' ').trim();
  }

  // Collapse whitespace left behind by either removal.
  title = title.replace(/\s{2,}/g, ' ').trim();

  return { title, tentative };
}

/* ── Term progress ────────────────────────────────────────────── */

export interface TermProgress {
  month: number;
  total: number;
  /** 0 to 1, for the bar. */
  fraction: number;
  /** Which side of the term today falls on. */
  state: 'before' | 'during' | 'after';
  /** Whole days until Term Start. 0 unless state is 'before'. */
  daysUntilStart: number;
}

/** Parses "YYYY-MM-DD" (or an ISO datetime) as a LOCAL date.
 *  `new Date('2026-10-22')` is parsed as UTC midnight, which renders as
 *  the 21st anywhere west of Greenwich. Date-only values have no
 *  timezone, so they are built field by field instead. */
export function parseNotionDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/**
 * "Month 2 of 6", plus which side of the term today is on.
 *
 * The term is INCLUSIVE of both end months: Nov 1 -> Apr 30 is six
 * months, not five. Counting the difference in month index alone gives
 * five, which is the off-by-one this used to ship.
 *
 * Before the term starts there is no "month 1" to be in yet, so the
 * caller gets state 'before' and a day count instead; after it ends,
 * 'after'. Clamping both into "month N of T" is what made a portal
 * opened a week early read as though work was already underway.
 */
export function termProgress(
  start: string | null,
  end: string | null,
  now: Date = new Date(),
): TermProgress | null {
  const s = parseNotionDate(start);
  const e = parseNotionDate(end);
  if (!s || !e || e <= s) return null;

  // Inclusive: the start month and the end month both count.
  const spanMonths = (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth());
  const total = Math.max(1, spanMonths + 1);

  const DAY = 24 * 60 * 60 * 1000;
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = midnight(now);

  if (today < midnight(s)) {
    return {
      month: 0,
      total,
      fraction: 0,
      state: 'before',
      daysUntilStart: Math.max(1, Math.round((midnight(s) - today) / DAY)),
    };
  }

  if (today > midnight(e)) {
    return { month: total, total, fraction: 1, state: 'after', daysUntilStart: 0 };
  }

  const elapsed = (now.getFullYear() - s.getFullYear()) * 12 + (now.getMonth() - s.getMonth());
  const month = Math.min(total, Math.max(1, elapsed + 1));

  // The bar runs to the END of the last day, so the final day is full.
  const span = midnight(e) + DAY - midnight(s);
  const fraction = Math.min(1, Math.max(0, (today - midnight(s)) / span));

  return { month, total, fraction, state: 'during', daysUntilStart: 0 };
}

/* ── To-dos ───────────────────────────────────────────────────── */

/** Statuses that take a row off the client's to-do list. */
export const CLOSED_STATUSES = ['Done', 'Skipped'] as const;

export function isOpenClientTodo(row: { owner: string | null; status: string | null }): boolean {
  if (row.owner !== 'Client') return false;
  return !(CLOSED_STATUSES as readonly string[]).includes(row.status ?? '');
}

/**
 * The only statuses a client may put one of their own steps into.
 *
 * Campaign Calendar also has "Skipped" and "Moved". Both are decisions
 * about the campaign rather than about whether a task is finished, so
 * they stay ours: a client ticking a box should never be able to drop a
 * step out of the plan.
 */
export const STEP_CLIENT_STATUSES = ['Not Started', 'In Progress', 'Done'] as const;

export type StepClientStatus = typeof STEP_CLIENT_STATUSES[number];

export function isStepClientStatus(value: unknown): value is StepClientStatus {
  return typeof value === 'string' && (STEP_CLIENT_STATUSES as readonly string[]).includes(value);
}

/**
 * May this viewer set this step's status?
 *
 * The pair to canSetStepDate, and it draws the line in the same place.
 * A client may tick their OWN steps and nothing else: ours are ours to
 * finish. One of us may tick any of them, whoever owns it, because
 * Blueprint HQ lists our steps and the client's side by side and the
 * tick box there has to work on both.
 *
 * Both ends are checked either way. A step sitting in Skipped or Moved
 * is one we took out of the plan, and a tick box must not quietly put
 * it back; that holds for us as much as for them, so taking a step
 * back into the plan stays a deliberate edit in Notion rather than
 * something a stray tap can do. Nor does either of us get to reach
 * Skipped or Moved from here, which is why the target is still checked
 * against the three.
 *
 * The role defaults to 'client', so a caller that does not say is held
 * to the stricter rule.
 */
export function canSetStepStatus(
  row: { owner: string | null; status: string | null },
  to: unknown,
  role: 'client' | 'admin' = 'client',
): boolean {
  if (role !== 'admin' && row.owner !== 'Client') return false;
  if (!isStepClientStatus(to)) return false;
  // A status Notion has not been given yet reads as Not Started, which
  // is where a step starts life anyway.
  return row.status === null || isStepClientStatus(row.status);
}

/**
 * May this step be marked as skipped from the portal?
 *
 * Only while it is open; a Done one is unticked first. A client may
 * skip their OWN steps and nothing else: the client saying "this one is
 * not happening" about their own job. One of us may skip any step,
 * whoever owns it. A role that is not 'admin' is held to the client's
 * rule. This is a deliberate button with words on it,
 * which is why it is its own rule and canSetStepStatus still refuses
 * Skipped: a tick box can never get here.
 */
export function canSkipStep(
  row: { owner: string | null; status: string | null },
  role: 'client' | 'admin' = 'client',
): boolean {
  if (role !== 'admin' && row.owner !== 'Client') return false;
  return row.status === null || row.status === 'Not Started' || row.status === 'In Progress';
}

/** What is said once a step is skipped. Pieces that went with it are
 *  counted, because they leave the month too. */
export function skippedWords(pieces: number): string {
  return pieces ? `Marked as skipped, with ${pieces} planned ${pieces === 1 ? 'piece' : 'pieces'}` : 'Marked as skipped';
}

/**
 * May this viewer take a skip back?
 *
 * Only the side that skipped it, which is what Last Edited By says. A
 * step we took out of the plan is not a client's to put back.
 */
export function canUnskipStep(
  row: { owner: string | null; status: string | null; lastEditedBy: string | null },
  to: unknown,
  by: 'Client' | 'Blueprint',
): boolean {
  if (row.status !== 'Skipped') return false;
  if (by !== 'Blueprint' && row.owner !== 'Client') return false;
  if (to !== 'Not Started' && to !== 'In Progress') return false;
  return row.lastEditedBy === by;
}

/** As long as a step's note may be. Notion holds 2,000 characters in
 *  one run of text, and a note is one run. */
export const MAX_STEP_NOTE = 2000;

/**
 * May this viewer write the note on this step?
 *
 * Only on a step whose master asks for one: the box is an answer to a
 * question the playbook put, not a comment thread on every row. After
 * that the line is where it is for a tick: a client writes on their
 * OWN steps, one of us on any, and nobody on a step that has been
 * taken out of the plan.
 */
export function canWriteStepNote(
  row: { owner: string | null; status: string | null; asksNotes?: boolean | null },
  role: 'client' | 'admin' = 'client',
): boolean {
  if (!row.asksNotes) return false;
  if (role !== 'admin' && row.owner !== 'Client') return false;
  return row.status === null || isStepClientStatus(row.status);
}

/**
 * A note as it will be stored, or undefined when it is not one.
 *
 * Trimmed, line endings made the same, and refused rather than cut
 * when it is too long: half a list of crowd moments saved as if it
 * were the whole list is worse than being told it did not fit. An
 * empty string is a real answer: it clears the note.
 */
export function cleanStepNote(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/\r\n?/g, '\n').trim();
  return text.length > MAX_STEP_NOTE ? undefined : text;
}

/** Is this step ticked off? */
export function isStepDone(row: { status: string | null }): boolean {
  return row.status === 'Done';
}

/* ── Calendar layers ─────────────────────────────────
   One calendar holds everything and the layers decide what you are
   looking at. These rules live here, next to the status rules they
   lean on, so the client portal and Blueprint HQ cannot drift into
   showing a client's own calendar two different ways. */

/**
 * The layers a calendar can show.
 *
 * Posts used to be one layer. It is split by who puts the piece up,
 * because that is the question the layer was always being asked:
 * "what is Blueprint putting out this month" and "what do I have to
 * post myself" are different lists, and one chip could only show both
 * or neither.
 *
 *   postsOurs    pieces in the Content Pipeline that we post
 *   postsTheirs  what the client posts
 *   postsPlan    posts of ours that are on a campaign's plan and have
 *                no piece in the pipeline yet (see stepLayers)
 */
export type CalendarLayer =
  'moments' | 'postsOurs' | 'postsTheirs' | 'postsPlan' | 'films' | 'todos' | 'blueprint';

/**
 * Statuses that take a step off the calendar altogether.
 *
 * Skipped and Moved are decisions about the campaign: the step is not
 * late, it is not coming. A calendar is a list of what is going to
 * happen, so a row nobody is going to do does not belong on it in any
 * layer, on either side of the portal.
 *
 * Done is different and stays: a finished step is a thing that
 * happened on that day, and the grid draws it ticked and stepped back.
 */
export const STEP_OFF_CALENDAR = ['Skipped', 'Moved'] as const;

export function showsOnCalendar(row: { status: string | null }): boolean {
  return !(STEP_OFF_CALENDAR as readonly string[]).includes(row.status ?? '');
}

/**
 * The clapperboard that marks a step as a shoot.
 *
 * There is no Type for "film": Campaign Calendar's Type is Admin or
 * Content and nothing else, so the one thing that distinguishes a
 * shoot from the post it feeds is the emoji Notion's playbooks put at
 * the front of the Item. That is load-bearing, which is why it is a
 * named constant with a test rather than a literal in a view.
 */
export const FILM_MARK = '\u{1F3A5}';

export function isFilmStep(row: { title: string | null }): boolean {
  return (row.title ?? '').trimStart().startsWith(FILM_MARK);
}

/* ── Flow: who does what ───────────────────────────────────────────
   Notion's Campaign Calendar has a Flow select that says, in one
   phrase, who makes a thing and who puts it out. It is the sharpest
   fact on a row and everything downstream reads it: which layer a
   step lands in, what the chip says, and whether the client may
   touch it. */

export type StepFlow =
  | 'Blueprint makes + posts'
  | 'Blueprint task'
  | 'Client task'
  | 'Client makes + posts'
  | 'Client films \u2192 Blueprint edits + posts'
  | 'Client film session'
  // A gym's two: we shoot and finish it, they put it out. See
  // src/data/client-types.ts for which client type is offered which.
  | 'Blueprint shoots + edits \u2192 Client posts'
  | 'Blueprint shoots + grades \u2192 Client edits + posts';

export const STEP_FLOWS: readonly StepFlow[] = [
  'Blueprint makes + posts',
  'Blueprint task',
  'Client task',
  'Client makes + posts',
  'Client films \u2192 Blueprint edits + posts',
  'Client film session',
];

/** Every flow any client type has. STEP_FLOWS above is the artist's
 *  six, in the order its pickers have always listed them; a picker
 *  for another type reads its own list off the type's config. */
export const ALL_STEP_FLOWS: readonly StepFlow[] = [
  ...STEP_FLOWS,
  SHOOTS_EDITS_FLOW as StepFlow,
  SHOOTS_GRADES_FLOW as StepFlow,
];

export function isStepFlow(v: unknown): v is StepFlow {
  return typeof v === 'string' && (ALL_STEP_FLOWS as readonly string[]).includes(v);
}

/** Which side a flow belongs to. Every flow names its owner in its
 *  own words, and this is that reading. */
export function flowOwner(flow: StepFlow | null): 'Blueprint' | 'Client' | null {
  switch (flow) {
    case 'Blueprint makes + posts':
    case 'Blueprint task':
    // Ours: they hand us footage and we cut it and put it out. The
    // filming has its own step, owned by them.
    case 'Client films \u2192 Blueprint edits + posts':
      return 'Blueprint';
    case 'Client task':
    case 'Client makes + posts':
    case 'Client film session':
    // A gym's two. Theirs: we shoot it and finish it, and the step is
    // the posting, which they do. Owner = Client is what lets them
    // tick it. Our half is not a step at all: it is the photo set or
    // footage batch the step owes, tracked as a delivery in HQ.
    case 'Blueprint shoots + edits \u2192 Client posts':
    case 'Blueprint shoots + grades \u2192 Client edits + posts':
      return 'Client';
    default:
      return null;
  }
}

/**
 * The Flow of a step: the one Notion holds, or the one Owner and Type
 * imply when Notion has not been given it yet.
 *
 * The fallback is not a guess. Owner and Type have always carried the
 * same fact in a coarser form, and on the live board every row that
 * HAS a Flow agrees with what Owner and Type imply, so deriving the
 * rest cannot contradict anything. The one distinction the fallback
 * cannot make is between the two Blueprint-posts flows, and that is a
 * distinction with no consequence: both mean we post it.
 *
 * This is what lets the layers key on Flow before the backfill has
 * written it onto every row.
 */
export function flowOf(row: {
  flow?: string | null;
  owner: string | null;
  type: string | null;
  title: string | null;
  kind?: string | null;
  momentType?: string | null;
}): StepFlow | null {
  // A moment is a date the steps count down to, not a job: nobody is
  // assigned to "the show". Asked first, because a moment carries an
  // Owner like anything else and would otherwise read as our task.
  if (row.kind === 'Moment' || row.momentType) return null;
  // Notion's own answer, but only when it agrees with Owner. Owner is
  // what the server enforces, so a row reading "Client task" while
  // Owner says Blueprint would put a to-do in front of a client that
  // they are then refused permission to tick. One mis-set select
  // should not be able to do that, so where the two contradict each
  // other the one with teeth wins and the flow is derived instead.
  if (isStepFlow(row.flow) && flowOwner(row.flow) === row.owner) return row.flow;
  if (row.owner === 'Blueprint') {
    // Content is a post; anything else of ours is a task. Falling to
    // "task" rather than to nothing matters: a row that classifies
    // into no layer is drawn on no screen, and a step of ours going
    // quietly invisible because someone left Type blank is the one
    // failure this has to not have.
    if (row.type === 'Content') return 'Blueprint makes + posts';
    return 'Blueprint task';
  }
  if (row.owner === 'Client') {
    if (row.type === 'Content') return 'Client makes + posts';
    if (isFilmStep(row)) return 'Client film session';
    return 'Client task';
  }
  return null;
}

/** Whether a flow is ours to carry out. A client reads these and
 *  cannot change them; the server enforces it, this only draws it. */
export function isBlueprintWork(row: {
  flow?: string | null;
  owner: string | null;
  type: string | null;
  title: string | null;
  kind?: string | null;
  momentType?: string | null;
}): boolean {
  return flowOf(row) === 'Blueprint task';
}

/** Who actually puts the thing out, for a flow that puts something
 *  out at all. Null for a flow that posts nothing. */
export function postsBy(flow: StepFlow | null): 'blueprint' | 'client' | null {
  switch (flow) {
    case 'Blueprint makes + posts':
    case 'Client films \u2192 Blueprint edits + posts':
      return 'blueprint';
    case 'Client makes + posts':
    case 'Blueprint shoots + edits \u2192 Client posts':
    case 'Blueprint shoots + grades \u2192 Client edits + posts':
      return 'client';
    default:
      return null;
  }
}

/** What a post is labelled with, said to the client. */
export const POSTS_LABEL: Record<'blueprint' | 'client', string> = {
  blueprint: 'Blueprint posts',
  client: 'You post',
};

/**
 * A flow as a short chip, said to the client.
 *
 * Said in the second person, because the whole question a client has
 * when they look at a day is "is this mine?". A post says who posts
 * it, which is the thing they actually have to know; a task of ours
 * just says Blueprint. A plain to-do of theirs says nothing, because
 * it already sits under Your to-dos wearing a box.
 */
export function flowChip(flow: StepFlow | null): string | null {
  switch (flow) {
    case 'Client film session': return 'You film';
    case 'Client makes + posts': return POSTS_LABEL.client;
    case 'Blueprint shoots + edits \u2192 Client posts': return POSTS_LABEL.client;
    case 'Blueprint shoots + grades \u2192 Client edits + posts': return 'You edit + post';
    case 'Blueprint makes + posts':
    case 'Client films \u2192 Blueprint edits + posts':
      return POSTS_LABEL.blueprint;
    case 'Blueprint task': return 'Blueprint';
    default:
      return null;
  }
}

/** The same, for a row rather than a flow. */
export function stepFlowChip(row: {
  flow?: string | null;
  owner: string | null;
  type: string | null;
  title: string | null;
  kind?: string | null;
  momentType?: string | null;
}): string | null {
  return flowChip(flowOf(row));
}

/**
 * Which layers a Campaign Calendar step belongs to. Some belong to two.
 *
 * Flow decides, and every flow lands somewhere:
 *
 *   Blueprint task                          → blueprint
 *   Blueprint makes + posts                 → postsPlan
 *   Client films → Blueprint edits + posts  → postsPlan
 *   Client makes + posts                    → postsTheirs, todos
 *   Client film session                     → films, todos
 *   Client task                             → todos
 *
 * A Blueprint task is ours alone even when it is a shoot. A shoot we
 * run is on the calendar as our work, not as a day the client has to
 * hold a camera, and putting it under Film days would read to them as
 * a job of theirs. Film days means THEIR film days, on both screens.
 *
 * Where a step of ours that posts something goes is the one rule
 * here with a reason behind it that is not obvious.
 *
 * "Blueprint posts" has to be exactly the pieces in the Content
 * Pipeline that we post: the same rows the month counter counts, so
 * that with only that chip on, the calendar and the counter are one
 * list. A campaign step is not a pipeline row. Most of them have one
 * (the card is drawn and the step is not), but a step whose piece has
 * not been made yet does not, and there are dozens of those in any
 * month a playbook has been applied to and nobody has planned yet. In
 * "Blueprint posts" they would make the calendar show pieces the
 * counter does not have.
 *
 * They do not go in Blueprint tasks either. That layer is our admin
 * work, and it was once swamped by exactly these rows: every post of
 * ours in the column meant for pitches and uploads.
 *
 * So they have a layer of their own, "On the plan": a post a campaign
 * calls for that has no piece behind it yet. It is also the list of
 * what still needs a row in the pipeline, which is worth having.
 *
 * "You post" has no counter to agree with, so it takes both the
 * pipeline rows the client posts and the campaign steps that are
 * theirs to post, which also stay on their to-do list.
 *
 * An item in two layers is drawn once and shows if EITHER is on.
 */
export function stepLayers(row: {
  title: string | null;
  owner: string | null;
  type: string | null;
  flow?: string | null;
  kind?: string | null;
  momentType?: string | null;
}): CalendarLayer[] {
  switch (flowOf(row)) {
    case 'Blueprint task': return ['blueprint'];
    case 'Blueprint makes + posts': return ['postsPlan'];
    case 'Client films \u2192 Blueprint edits + posts': return ['postsPlan'];
    case 'Client makes + posts': return ['postsTheirs', 'todos'];
    // A gym's posts: ours to shoot and finish, theirs to put out, so
    // they sit exactly where a post of the client's own sits.
    case 'Blueprint shoots + edits \u2192 Client posts': return ['postsTheirs', 'todos'];
    case 'Blueprint shoots + grades \u2192 Client edits + posts': return ['postsTheirs', 'todos'];
    case 'Client film session': return ['films', 'todos'];
    case 'Client task': return ['todos'];
    default: return [];
  }
}

/**
 * The layers each surface has, in chip order.
 *
 * Blueprint tasks is a property of the SCREEN rather than of whoever
 * is looking at it. The client portal does not have that layer at all,
 * not even when one of us is standing in a client's portal: the
 * portal's own Notion query never fetches an Owner=Blueprint,
 * Type=Admin row, so the chip could only ever be an empty layer there,
 * and an empty layer is worse than no layer. Our admin work is on our
 * own screen, which is Blueprint HQ, and HQ's query does fetch them.
 *
 * A step can therefore be classified into a layer that the surface
 * drawing it does not offer. That is deliberate and it is how those
 * rows stay off a client's calendar: nothing matches an enabled layer,
 * so nothing is drawn.
 */
/* ── what an item IS ───────────────────────────────────────────────
   One function decides what colour and what words an item gets, so
   the calendar, the Home rows, the drawer and Blueprint HQ can never
   disagree about whether something is a show or a to-do. */

export type ItemKind = 'show' | 'release' | 'content' | 'moment' | 'todo' | 'task';

export const KIND_LABEL: Record<ItemKind, string> = {
  show: 'Show', release: 'Release', content: 'Content',
  moment: 'Moment', todo: 'Your to-do', task: 'Task',
};

/** Shows and releases read off a Moment Type, which is free text in
 *  Notion: "Single Drop" and "Release" are the same thing to us. */
export function momentKindOf(momentType: string | null): 'show' | 'release' | 'moment' {
  // A Moment Type a client type lists is read exactly as that type's
  // config says. This is what keeps a gym's "Showcase" from being read
  // as a show by the rule below, which matches on the word.
  const spec = momentSpec(momentType);
  if (spec) return spec.kind;
  const mt = (momentType ?? '').toLowerCase();
  if (mt.includes('show')) return 'show';
  if (mt.includes('release') || mt.includes('drop') || mt.includes('single')) return 'release';
  return 'moment';
}

export function itemKind(it: {
  momentType: string | null;
  type: string | null;
  owner?: string | null;
  status?: string | null;
  kind?: string | null;
}): ItemKind {
  if (isOpenClientTodo(it as Parameters<typeof isOpenClientTodo>[0])) return 'todo';
  const m = momentKindOf(it.momentType);
  if (m !== 'moment') return m;
  if (it.type === 'Content') return 'content';
  // Only a moment is a Moment. Everything left is a step, and calling
  // one of those a moment put the word "Moment" at the top of the
  // drawer of every task we do for a client.
  return it.kind === 'Moment' || it.momentType ? 'moment' : 'task';
}

/** The same rule applied to a moment on its own. A step's left edge
 *  wears this, so the two can never disagree. */
export function momentKind(m: { momentType: string | null }): 'show' | 'release' | 'moment' {
  return momentKindOf(m.momentType);
}

/* ── a Content Pipeline card on the calendar ───────────────────────
   A card is not a step, and it can sit on two days: the day it posts,
   and the day it has to be filmed. Both screens build those rows, so
   both ask these. */

/** Once the footage is in, the film date is history: the shoot is
 *  done and a chip telling anyone to film it is a lie. A card at any
 *  of these has nothing left to shoot. */
export const CARD_FILMED: readonly string[] = [
  'Posted', 'Footage In', 'Editing', 'Ready for Review', 'Approved', 'Scheduled',
];

/** Whether a card still earns a row on its film day. */
export function cardFilmRow(c: { filmBy: string | null; status: string | null }): boolean {
  if (!c.filmBy) return false;
  return !CARD_FILMED.includes(c.status ?? '');
}

/** Whether a card is on the calendar at all. Skipped is not a plan. */
export function cardOnCalendar(c: { status: string | null }): boolean {
  return c.status !== 'Skipped';
}

/* ── one film day per campaign ─────────────────────────────────────
   A campaign's film day is the 🎥 step. The deliverables that come out
   of that shoot each carry a Film By as well, so the same shoot used
   to draw four chips on one day: the step, plus one per asset. The
   step is the single source, and the cards fall silent. */

/** Which campaigns are already covered by a film session, and how to
 *  get from a card's relation to the campaign it belongs to. */
/* ── which campaign a card belongs to ─────────────────────────────
   A content row's Campaign relation points at the STEP it delivers
   ("Announce: artwork + pre-save"), not at the moment that step counts
   down to. The board groups by moment, so the link has to be followed
   one hop. Both shapes are accepted: a row linked straight to a moment
   resolves to itself. */

export interface MomentRef {
  id: string;
  title: string;
  date: string | null;
  momentType: string | null;
}

/** Every id a card might be linked to, mapped to the moment it means. */
export function cardMomentIndex(items: readonly {
  id?: string | null; title: string | null; date: string | null;
  kind?: string | null; momentType?: string | null;
  moment: { id: string; title: string; date: string | null; momentType?: string | null } | null;
  momentGone?: string | null;
}[]): Map<string, MomentRef> {
  const out = new Map<string, MomentRef>();
  for (const it of items) {
    if (!it.moment && it.id && it.momentGone) {
      // What is left of a deleted moment is still one campaign: the
      // pieces that went out for it sit together, under its name.
      const key = `gone:${it.momentGone.toLowerCase()}`;
      const m = out.get(key) ?? {
        id: key, title: `${it.momentGone} (moment deleted)`, date: null, momentType: null,
      };
      out.set(key, m);
      out.set(sameId(it.id), m);
      continue;
    }
    if (it.moment?.id) {
      const m: MomentRef = {
        id: it.moment.id, title: it.moment.title,
        date: it.moment.date, momentType: it.moment.momentType ?? null,
      };
      out.set(sameId(m.id), out.get(sameId(m.id)) ?? m);
      if (it.id) out.set(sameId(it.id), out.get(sameId(m.id))!);
    } else if (it.id && (it.kind === 'Moment' || (it.kind == null && it.momentType))) {
      if (!out.has(sameId(it.id))) {
        out.set(sameId(it.id), {
          id: it.id, title: it.title ?? '', date: it.date, momentType: it.momentType ?? null,
        });
      }
    }
  }
  return out;
}

/** The moment a card belongs to, or null: either it is linked to
 *  nothing, or to a step this reader cannot see. */
export function cardMoment(
  card: { campaign: readonly string[] },
  index: Map<string, MomentRef>,
): MomentRef | null {
  for (const raw of card.campaign) {
    const hit = index.get(sameId(raw));
    if (hit) return hit;
  }
  return null;
}

export interface FilmCover {
  /** Moment ids carrying at least one live Client film session step. */
  moments: Set<string>;
  /** Step id to its moment id, because a card's Campaign relation may
   *  point at either one. */
  stepMoment: Map<string, string>;
}

export function filmCover(
  items: readonly {
    id: string; kind?: string | null; momentType?: string | null;
    status: string | null; flow?: string | null; owner: string | null;
    type: string | null; title: string | null;
    moment: { id: string } | null;
  }[],
): FilmCover {
  const moments = new Set<string>();
  const stepMoment = new Map<string, string>();
  for (const it of items) {
    if (!it.moment?.id) continue;
    const m = sameId(it.moment.id);
    stepMoment.set(sameId(it.id), m);
    // A shoot taken out of the plan covers nothing, so the cards that
    // came off it go back to speaking for themselves.
    if (it.status === 'Skipped' || it.status === 'Moved') continue;
    if (flowOf(it) === 'Client film session') moments.add(m);
  }
  return { moments, stepMoment };
}

/**
 * Whether this card's film day is already drawn by a 🎥 step.
 *
 * The relation can point at the moment or at one of its steps, so both
 * are followed. A card linked to nothing, which is most of the
 * client's own planned content, is never covered: it is the only thing
 * that knows its own shoot date.
 */
export function cardFilmCovered(
  card: { campaign: readonly string[] },
  cover: FilmCover,
): boolean {
  for (const raw of card.campaign) {
    const id = sameId(raw);
    if (cover.moments.has(id)) return true;
    const via = cover.stepMoment.get(id);
    if (via && cover.moments.has(via)) return true;
  }
  return false;
}

/**
 * A card's Campaign relation points at a Campaign Calendar row, and
 * on the live board it points at a STEP rather than at the moment:
 * "Faith Rave flyer · IG story" hangs off "Announce: flyer, date,
 * ticket link".
 *
 * Both were drawn, so the same thing appeared twice on one day. The
 * card wins: it is the deliverable, it names the actual asset, and
 * one step often has three of them ("· IG story", "· IG post",
 * "· Eventbrite banner") where the step says only "Announce". Keeping
 * the step instead would collapse three named assets into one line of
 * instructions.
 *
 * Returns the step ids that a card has claimed, so the calendar can
 * leave them out.
 */
/** Notion hands the same id back with and without dashes depending on
 *  where it came from, so every comparison goes through this. The
 *  server has its own copy under another name for its cache keys;
 *  this is the one the browser code shares. */
export const sameId = (id: unknown): string =>
  String(id ?? '').replace(/-/g, '').toLowerCase();

export function stepsCoveredByCards(
  cards: Array<{ status: string | null; campaign: string[] }>,
): Set<string> {
  const out = new Set<string>();
  for (const c of cards) {
    if (!cardOnCalendar(c)) continue;
    for (const id of c.campaign ?? []) out.add(sameId(id));
  }
  return out;
}

/** What the chip says. A film row names the job, not the post, so a
 *  shoot and the thing it feeds do not read identically two weeks
 *  apart. */
export function cardRowTitle(title: string, role: 'post' | 'film'): string {
  return role === 'film' ? `Film \u00b7 ${title}` : title;
}

/** Every layer there is. HQ draws all of them. */
export const ALL_LAYERS: readonly CalendarLayer[] =
  ['moments', 'postsOurs', 'postsTheirs', 'postsPlan', 'films', 'todos', 'blueprint'];

/**
 * The layers the client's portal has a chip for.
 *
 * postsPlan is not one of them. It is the layer for a post a campaign
 * calls for that has no piece in the pipeline yet, and pieces are now
 * made with their steps, so on a client's calendar the chip was a
 * switch for an empty list. A step that does turn up there is still
 * drawn: it is shown with Blueprint posts (see foldLayer). HQ keeps
 * the chip, as "No piece yet", because to us an entry in it is a job.
 */
export const PORTAL_LAYERS: readonly CalendarLayer[] = ALL_LAYERS.filter((l) => l !== 'postsPlan');

/**
 * The chip a layer is switched by, on a screen that has these chips.
 *
 * A layer the screen has is its own chip. postsPlan on a screen
 * without it rides with Blueprint posts, which is what it is: a post
 * of ours that is coming. Nothing is ever left in a layer no chip can
 * turn on.
 */
export function foldLayer(layer: CalendarLayer, shown: readonly CalendarLayer[]): CalendarLayer {
  if (shown.includes(layer)) return layer;
  return layer === 'postsPlan' ? 'postsOurs' : layer;
}

/**
 * Which post layer a Content Pipeline row is in.
 *
 * Posted By decides, and it is the same test the month counter makes,
 * which is the point. A row with nobody named as posting it is not one
 * of ours to count, so it is kept out of Blueprint posts and shown
 * with the client's, where it is at least on screen.
 */
export function cardPostLayer(card: { postedBy: string | null }): CalendarLayer {
  return card.postedBy === 'Blueprint' ? 'postsOurs' : 'postsTheirs';
}

/** A layer list a browser saved before the split, brought up to date:
 *  whoever had Posts on has every part of it on. */
export function migrateLayers(saved: readonly string[]): string[] {
  return saved.flatMap((l) => (l === 'posts' ? ['postsOurs', 'postsTheirs', 'postsPlan'] : [l]));
}

/** HQ draws every layer: the portal's, and "No piece yet", which is
 *  a list of work for us and nothing a client needs a switch for. */
export const HQ_LAYERS: readonly CalendarLayer[] = [...ALL_LAYERS];

/* ── Moving things on the calendar ────────────────────────────── */

/**
 * How far one drag may move a moment.
 *
 * A drop two months out is a mistake you can make with a mouse. A year
 * is not a mistake, it is a different plan, and a different plan is a
 * conversation rather than a drag.
 */
export const MAX_MOVE_DAYS = 90;

export function isMoveDays(value: unknown): value is number {
  return typeof value === 'number'
    && Number.isInteger(value)
    && value !== 0
    && Math.abs(value) <= MAX_MOVE_DAYS;
}

/** A plain Notion date, which is all this calendar holds: every row in
 *  Campaign Calendar is a bare day, with no end and no time. */
export function isIsoDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const t = Date.parse(`${value}T00:00:00Z`);
  // Parsing is not enough: Date.parse rolls 2026-02-31 forward into
  // March and reports success, so a day that comes back as a different
  // day was never a day. Shifting one of those would write a date
  // nobody asked for.
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === value;
}

/**
 * The statuses a cascade leaves where they are.
 *
 * A step we skipped, took out of the plan, or already finished is a
 * record of what happened. Dragging the release to a new week does not
 * get to rewrite that.
 */
export const STEP_FROZEN_STATUSES = ['Skipped', 'Moved', 'Done'] as const;

export function movesWithMoment(row: { status: string | null }): boolean {
  return !(STEP_FROZEN_STATUSES as readonly string[]).includes(row.status ?? '');
}

/**
 * May this viewer give this step a different date?
 *
 * A client may move their own steps and nothing else: ours are ours to
 * schedule, and a step sitting in Skipped or Moved is out of the plan.
 * One of us standing in their portal may move any step, which is the
 * single place an admin is allowed more than the client.
 */
export function canSetStepDate(
  row: { owner: string | null; status: string | null },
  role: 'client' | 'admin',
): boolean {
  if (role === 'admin') return true;
  if (row.owner !== 'Client') return false;
  return row.status === null || isStepClientStatus(row.status);
}

/** Whole days from one plain date to another. Both are read at
 *  midnight UTC, so no daylight saving hour can turn 7 days into 6. */
export function daysBetween(from: unknown, to: unknown): number | null {
  if (!isIsoDay(from) || !isIsoDay(to)) return null;
  const DAY = 24 * 60 * 60 * 1000;
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY,
  );
}

/** A date, N days later. A datetime stays a datetime, though nothing
 *  in this calendar has ever been one. */
export function shiftIsoDay(value: string, days: number): string | null {
  const DAY = 24 * 60 * 60 * 1000;
  if (isIsoDay(value)) {
    return new Date(Date.parse(`${value}T00:00:00Z`) + days * DAY)
      .toISOString().slice(0, 10);
  }
  const t = Date.parse(value);
  if (Number.isNaN(t)) return null;
  return new Date(t + days * DAY).toISOString();
}

/* ── Shapes the browser receives ──────────────────────────────── */

export interface PortalClient {
  artist: string;
  tier: string | null;
  stage: string | null;
  termStart: string | null;
  termEnd: string | null;
  announcement: string | null;
  driveFolder: string | null;
  contentVault: string | null;
  roadmapLink: string | null;
  accessComplete: boolean;
  /** The client's own words, shown as a quote on Home. */
  goals: string | null;
  goalDeadline: string | null;
  goalInstagramFollowers: number | null;
  goalSongsAt10k: number | null;
  goalShowsPerMonth: number | null;
  /** Where they keep their footage, once they have said. Absent
   *  until then, which is when the Files tab asks. */
  footageStorage?: string;
  /** The client type's id (see src/data/client-types.ts). Absent on
   *  an artist, which is every payload from before types existed. */
  type?: string;
}

/** The moment a step belongs to, flattened to four fields.
 *
 *  A relation could carry the whole related page. It carries these
 *  four and nothing else, so a moment's Notes or Offset cannot ride
 *  into the browser on the back of a step. */
/* ── a moment that was deleted ────────────────────────────────────
   Deleting a moment takes its open steps with it. What was already
   done stays where it was, and so that it can still say what it was
   for, each row that stays gets one line in its Notes. Notes are ours
   and never sent to a client; the server reads the line and sends on
   only the moment's name, which the client could already see. */

const MOMENT_DELETED_LINE = /^Moment deleted (\d{4}-\d{2}-\d{2}): (.+)$/;

/** The line a row that outlives its moment is given. */
export function momentDeletedNote(today: string, title: string): string {
  return `Moment deleted ${today}: ${title.replace(/\s+/g, ' ').trim().slice(0, 120) || 'Untitled moment'}`;
}

/** The name of the deleted moment a row was part of, or null. */
export function readMomentDeleted(notes: string | null | undefined): string | null {
  let found: string | null = null;
  for (const line of String(notes ?? '').split('\n')) {
    const m = MOMENT_DELETED_LINE.exec(line.trim());
    if (m) found = m[2].trim();
  }
  return found;
}

/** What a row says about it. */
export const MOMENT_DELETED_WORDS = 'Moment deleted';

export interface PortalMoment {
  id: string;
  title: string;
  momentType: string | null;
  date: string | null;
}

export interface PortalCalendarItem {
  title: string;
  tentative: boolean;
  kind: string | null;
  momentType: string | null;
  date: string | null;
  status: string | null;
  type: string | null;
  owner: string | null;
  playbook: string | null;
  phase: string | null;
  where: string | null;
  whyItMatters: string | null;
  /** The creative brief. Absent on rows read before the field existed. */
  brief?: string | null;
  /** The step asks the client to write something down. */
  asksNotes?: boolean;
  /** What they wrote. Null when nothing has been written. */
  clientNotes?: string | null;
  /** A step of ours the client added by applying a playbook, which we
   *  have not confirmed yet. Present only when true. */
  pending?: boolean;
  /** On a film session: ids of the pieces it is filmed for. Present
   *  only when there are some. */
  feeds?: string[];
  venueCity: string | null;
  ticketLink: string | null;
  /** Who makes it and who posts it, as Notion's Flow select says it.
   *  Null on a moment, and on a step Notion has not been given one. */
  flow?: string | null;
  /** The Notion page id, so steps can be grouped by their moment. */
  id: string;
  /** For a step: the moment it promotes. Null for a moment itself. */
  moment: PortalMoment | null;
  /** The name of the moment this was part of, when that moment has
   *  been deleted and this row was finished enough to stay. */
  momentGone?: string;
  /** Release moments only. */
  streamsToDate: number | null;
  /** Show moments only. */
  ticketsSold: number | null;
  /** Show moments only: how many tickets there were to sell. */
  capacity: number | null;
}

export interface PortalSnapshot {
  date: string | null;
  type: string | null;
  dataSource: string[];
  growthScore: number | null;
  /** Mason's note on the month. Rendered at the top of Reports, and
   *  absent on an older payload. */
  summary?: string | null;
  /** The month's headline, one line. Shown on the Reports row next to
   *  the download, because it is the reason to open the PDF. */
  win?: string | null;
  /** Our own /portal/<slug>/files/... URL for the report PDF, or null
   *  when this month has not been generated. Never an R2 URL: the
   *  session check lives on our endpoint. */
  reportPdf?: string | null;
  /** When the report went out. Null on a month published before this
   *  field existed. */
  publishedAt?: string | null;
  /** Metric name -> value. Only metrics that actually have a number. */
  metrics: Record<string, number>;
}

/**
 * Snapshots with the newest first, so index 0 is "now" and index 1 is
 * the month before.
 *
 * The server sends them OLDEST first (fetchSnapshots sorts by Date,
 * ascending), and everything in the browser that says "latest" reads
 * index 0. This is the one place that turns one into the other. It is
 * the same comparison the Reports tab makes, so Home and Reports can
 * never disagree about which month is the current one: a row with no
 * date counts as the oldest, and two rows on the same day keep the
 * order they arrived in. Returns a copy.
 */
export function snapshotsNewestFirst<T extends { date: string | null }>(
  snapshots: readonly T[] | null | undefined,
): T[] {
  const time = (s: T) => parseNotionDate(s.date)?.getTime() ?? 0;
  return [...(snapshots ?? [])].sort((a, b) => time(b) - time(a));
}

/* ── Audits ───────────────────────────────────────────────────────
   What a client sees of a growth audit: the date, the window, the
   score, the one-paragraph summary and a link to the PDF. The eight
   individual scores, the offer, the prospect name and the share link
   are NOT here, and that is the point of a separate type rather than
   passing the row through.
   ────────────────────────────────────────────────────────────── */

/** Audits properties a client may see. A new field is invisible to the
 *  portal until it is added here AND read into PortalAudit. */
export const AUDIT_CLIENT_FIELDS = [
  'Audit',
  'Audit Date',
  'Data Window',
  'Platforms Reviewed',
  'Short Version',
  'Audit PDF',
] as const;

/** The tripwire list. These exist on the row and must never ship to a
 *  client: the offer is a price, the share link is a credential, and
 *  the prospect name belongs to somebody else. */
export const AUDIT_NEVER_SEND = [
  'Offer',
  'Share Link',
  'Prospect Name',
  'Book a Call Link',
  'Positioning Read',
  'Status',
] as const;

export interface PortalAudit {
  id: string;
  title: string;
  auditDate: string | null;
  dataWindow: string | null;
  platformsReviewed: string | null;
  shortVersion: string | null;
  /** Our own files URL, or null when no PDF has been generated. */
  pdf: string | null;
  /** Out of 40, or null when the scores are not all filled in. */
  score: number | null;
}

/** Who is looking at this portal, as the browser is told it.
 *
 *  Nothing here is a permission. It decides what the header draws: a
 *  sign-out for everyone, and for us a list of the portals we can
 *  step into. Every write is decided again on the server, from the
 *  signed cookie, never from this. */
export interface PortalViewer {
  role: 'client' | 'admin';
  /** Admins only: the clients whose portal is switched on. */
  clients?: Array<{ slug: string; artist: string }>;
  /** The Content Vault is set up on this deployment. Without it the
   *  Vault tab is not drawn for a client. */
  vault?: boolean;
  /** The tutorial, when it is switched on for clients: whether this
   *  person has been offered it, and the steps they have been shown.
   *  Absent for one of us, and while it is switched off. */
  tour?: { prompted: boolean; seen: string[] };
}

/** A brief is either a PDF we hold or a link to one somebody else
 *  holds. The client opens both the same way; only the subtitle and
 *  the icon differ. */
export type PortalBriefKind = 'pdf' | 'link';

/** The client's brand brief. Absent on an older payload, and null
 *  when the client has none.
 *
 *  The pointer is the Clients row's `Brand Brief PDF` property, for
 *  both kinds. An upload sets it to our own file URL and puts the
 *  bytes in R2; a pasted link sets it to somebody else's URL and
 *  there are no bytes. See src/server/brief.ts. */
export interface PortalBrief {
  /** Root-relative for a PDF of ours, absolute for a link. */
  url: string;
  kind: PortalBriefKind;
  /** Bytes. Null for a link: we do not fetch what we do not hold. */
  size: number | null;
  /** ISO. When the PDF landed in R2. Null for a link, and for a PDF
   *  R2 gave no date for. */
  uploaded: string | null;
  /** "figma.com", for a link. Null for a PDF, which is ours. */
  host: string | null;
}

export interface PortalPayload {
  client: PortalClient;
  /** Absent on an older payload, which reads as a client with none. */
  brief?: PortalBrief | null;
  /** Absent on an older payload, which reads as a plain client. */
  viewer?: PortalViewer;
  calendar: PortalCalendarItem[];
  snapshots: PortalSnapshot[];
  /** The client's own content board. Absent on an older payload. */
  content?: import('./portal-content').PortalContentItem[];
  /** Bucket, format and platform options, read from Notion's schema
   *  so a bucket added there appears here without a deploy. */
  contentSchema?: import('./portal-content').PortalContentSchema;
  /** Published client audits, newest first. Absent on an older
   *  payload, which reads as a client with none. */
  audits?: PortalAudit[];
  /** Photo sets and footage batches we owe, for a client type that
   *  has them. Absent for an artist. See src/data/deliveries.ts. */
  deliveries?: import('./deliveries').Delivery[];
  /** To-dos somebody typed in, for the home page's card. Absent on an
   *  older payload, which reads as none. See src/data/todos.ts. */
  todos?: import('./todos').PortalTodo[];
  /** Admin only, grafted per request and never cached. Everything in
   *  here is a draft or a control, so it must not be able to reach a
   *  client even through a stale cache entry. */
  admin?: PortalAdmin;
}

/** The rows Mason sees that a client does not: unpublished months, and
 *  every audit rather than only the published ones. */
export interface PortalAdmin {
  snapshots: PortalAdminSnapshot[];
  audits: PortalAdminAudit[];
}

export interface PortalAdminSnapshot {
  id: string;
  date: string | null;
  type: string | null;
  published: boolean;
  win: string | null;
  reportPdf: string | null;
  publishedAt: string | null;
}

export interface PortalAdminAudit {
  id: string;
  title: string;
  auditDate: string | null;
  audience: 'Client' | 'Prospect';
  status: string | null;
  published: boolean;
  pdf: string | null;
  shareLink: string | null;
}

/** Headline metrics, in the order the Reports section shows them.
 *  Anything with no data on either snapshot is hidden, so this list is
 *  an ordering, not a promise that all of them exist. */
export const HEADLINE_METRICS = [
  'Instagram · Followers',
  'TikTok · Followers',
  'YouTube · Subscribers',
  'Spotify · Monthly Listeners',
  'Spotify · Followers',
  'SoundCloud · Followers',
  'Facebook · Followers',
  'Threads · Followers',
  'X · Followers',
  'Email + SMS List',
] as const;

/* ── 90-day goals ─────────────────────────────────────────────── */

/** A song "counts" at this many streams. The goal is named for it. */
export const SONG_STREAM_TARGET = 10_000;

export interface GoalProgress {
  baseline: number;
  current: number;
  target: number;
  /** Movement since the baseline, which is what the client did. */
  gained: number;
  /** 0 to 1 of the way from baseline to target. */
  fraction: number;
}

/**
 * Progress from where they started to where they said they would be.
 *
 * Measured from the BASELINE, not from zero: a client who starts at
 * 3,117 of 5,000 has not already done 62% of the work, they have done
 * none of it yet. Starting the bar at the baseline is the only version
 * that moves when they move.
 */
export function goalProgress(baseline: number, current: number, target: number): GoalProgress {
  const span = target - baseline;
  const gained = current - baseline;
  const fraction = span <= 0
    ? (current >= target ? 1 : 0)
    : Math.min(1, Math.max(0, gained / span));
  return { baseline, current, target, gained, fraction };
}

/**
 * Is this text a placeholder rather than a value?
 *
 * A Notion text column gets filled with an em dash or "TBD" when there
 * is nothing to say yet. That is a person writing "blank", and it
 * reaches a client as "Your to-do · —" or a drawer row reading
 * "Channel —". Treated as empty, those rows simply do not appear.
 */
const PLACEHOLDER = /^(?:[-–—]+|n\/?a|tbd|tba|none|null)$/i;

export function cleanText(value: string | null): string | null {
  if (value === null) return null;
  const s = value.trim();
  return !s || PLACEHOLDER.test(s) ? null : s;
}

/** Release moments that have cleared the stream target. */
export function songsAtTarget(
  items: Array<{ momentType: string | null; streamsToDate: number | null }>,
  target: number = SONG_STREAM_TARGET,
): number {
  return items.filter(
    (i) => (i.momentType ?? '').toLowerCase().includes('release')
      && typeof i.streamsToDate === 'number'
      && i.streamsToDate >= target,
  ).length;
}

/**
 * Show moments in the same calendar month as `when`.
 *
 * Shows played before the term started are not ours to count. Without
 * `termStart` the month on its own decides, which is what the calendar
 * page wants; the goal card always passes it.
 */
export function showsInMonth(
  items: Array<{ kind: string | null; momentType: string | null; date: string | null }>,
  when: Date = new Date(),
  termStart: string | null = null,
): number {
  const start = parseNotionDate(termStart);
  return items.filter((i) => {
    if (!(i.momentType ?? '').toLowerCase().includes('show')) return false;
    const d = parseNotionDate(i.date);
    if (!d) return false;
    if (start && d < start) return false;
    return d.getFullYear() === when.getFullYear() && d.getMonth() === when.getMonth();
  }).length;
}

/**
 * The weekly pace that still reaches `target` by `deadline`.
 *
 * Null when there is no deadline, when it has passed, or when the goal
 * is already met: a number of followers per week is only useful advice
 * while there is still time to act on it.
 */
export function weeklyPaceNeeded(
  current: number, target: number, deadline: string | null, now: Date = new Date(),
): number | null {
  if (current >= target) return null;
  const days = daysUntil(deadline, now);
  if (days === null || days <= 0) return null;
  return (target - current) / (days / 7);
}

/**
 * Shows per month since the term started.
 *
 * Counts part months as whole ones, because a client three weeks into
 * month one has not played "shows per 0.7 months". The floor of 1 is
 * what stops the average reading as infinity on day two.
 */
export function showsPerMonthAverage(
  items: Array<{ kind: string | null; momentType: string | null; date: string | null }>,
  termStart: string | null,
  now: Date = new Date(),
): number | null {
  const start = parseNotionDate(termStart);
  if (!start || now < start) return null;

  const shows = items.filter((i) => {
    if (!(i.momentType ?? '').toLowerCase().includes('show')) return false;
    const d = parseNotionDate(i.date);
    return !!d && d >= start && d <= now;
  }).length;

  const months = Math.max(
    1,
    (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth()) + 1,
  );
  return shows / months;
}

/** Whole days from today to a date. Negative once it has passed. */
export function daysUntil(date: string | null, now: Date = new Date()): number | null {
  const d = parseNotionDate(date);
  if (!d) return null;
  const DAY = 24 * 60 * 60 * 1000;
  const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  return Math.round((midnight(d) - midnight(now)) / DAY);
}
