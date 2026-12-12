/* ──────────────────────────────────────────────────────────────
   The tutorial: every step, and the rules about them.

   This file is the one source. A step is one entry here plus one
   attribute on the thing it points at:

       { id: 'home.todos', ... }      and      data-tour="home.todos"

   All the words a person reads are here, never in a component. The
   engine (src/scripts/portal-tour.ts) only finds the attribute, draws
   a box beside it and counts. It never clicks, saves, ticks, moves or
   uploads anything.

   A step whose feature is not on the page for this person is skipped
   and not counted: a gym has no month counter, a new client has no
   goals card yet, a phone has no Unscheduled tray. Nothing here has
   to know why.

   The order of this list is the order the steps are shown in.

   `npm run test:tour` holds this list and the attributes together:
   a step with no attribute, an attribute with no step, and a launch
   switch turned on over placeholder words all fail it.
   ────────────────────────────────────────────────────────────── */

import type { ClientTypeId } from './client-types';

export type TourAudience = 'client' | 'hq';

/* ── the launch switches ────────────────────────────────────────
   Off means nothing about the tutorial reaches that audience: no
   first-time prompt, no menu items, no icons, nothing recorded. One
   of us looking at a client's portal can still start it from the
   menu, as a preview, and that records nothing either way.

   Turning one on is a change to this line. The check refuses it
   while any of that audience's steps still says "Placeholder". */
export const TOUR_LAUNCHED: Record<TourAudience, boolean> = {
  client: false,
  hq: false,
};

export interface TourText { title: string; body: string }

export interface TourStep {
  /** Also the anchor: the element carries data-tour="<id>". */
  id: string;
  audience: TourAudience;
  /** The tab it is on, by the tab's own id. */
  page: string;
  title: string;
  body: string;
  /** Only these client types get it. Absent means every type. */
  types?: ClientTypeId[];
  /** Different words for one client type. Whatever is left out falls
   *  back to the title and body above. */
  byType?: Partial<Record<ClientTypeId, Partial<TourText>>>;
  /** Not part of the walkthrough: an "i" beside the feature only. */
  infoOnly?: boolean;
  /** Gets an "i" beside the feature (Phase 2 draws them). */
  info?: boolean;
}

/** What marks words nobody has written yet. */
export const PLACEHOLDER = 'Placeholder';
export const isPlaceholder = (t: TourText): boolean =>
  t.title.startsWith(PLACEHOLDER) || t.body.startsWith(PLACEHOLDER);

const ph = (what: string): string => `${PLACEHOLDER}. ${what}`;

/** The first-time prompt, and the words on the controls. */
export const TOUR_WORDS: Record<TourAudience, {
  promptTitle: string; promptBody: string; start: string; later: string;
  menuPage: string; menuFull: string; none: string;
}> = {
  client: {
    promptTitle: 'Placeholder: want a quick tour?',
    promptBody: ph('One or two lines inviting them to take the tutorial, and saying it is in the menu under their name any time.'),
    start: 'Start',
    later: 'Not now',
    menuPage: 'Tutorial for this page',
    menuFull: 'Full tutorial',
    none: 'There is no tutorial for this page yet.',
  },
  hq: {
    promptTitle: 'Placeholder: want a quick tour of HQ?',
    promptBody: ph('One or two lines.'),
    start: 'Start',
    later: 'Not now',
    menuPage: 'Tutorial for this page',
    menuFull: 'Full tutorial',
    none: 'There is no tutorial for this page yet.',
  },
};

const c = (page: string, id: string, title: string, what: string, more: Partial<TourStep> = {}): TourStep =>
  ({ id, audience: 'client', page, title, body: ph(what), ...more });

export const TOUR_STEPS: TourStep[] = [
  /* ── Home ──────────────────────────────────────────────────── */
  c('home', 'shell.nav', 'Getting around', 'The tabs: what each one is for, in a line.'),
  c('home', 'home.term', 'Your term', 'Which month of the term this is and how far through.'),
  c('home', 'home.goals', 'Your 90-day goals', 'The goals we set together and how close each one is.', {
    byType: { 'cheer-gym': { body: ph('Gym wording: followers and shares goals, no songs or shows.') } },
  }),
  c('home', 'home.kpis', 'Your numbers', 'The headline numbers from the latest report. Each opens its detail in Reports.'),
  c('home', 'home.todos', 'Your to-dos', 'What is on you in the next two weeks. Tick one off when it is done.'),
  c('home', 'home.todos.add', 'Add your own', 'Add a to-do of your own, with a date if it has one.'),
  c('home', 'home.comingUp', 'Coming up', 'What Blueprint is doing for you in the next two weeks.'),
  c('home', 'shell.account', 'Your menu', 'Notifications, this tutorial, and log out live here.'),

  /* ── Calendar ──────────────────────────────────────────────── */
  c('calendar', 'calendar.views', 'Month, week or agenda', 'Three ways to look at the same calendar.'),
  c('calendar', 'calendar.adds', 'Add to your calendar', 'Add a to-do of your own, or a moment to plan with a playbook.'),
  c('calendar', 'calendar.quickViews', 'Quick views', 'Everything, content only, your week, or campaigns.'),
  c('calendar', 'calendar.layers', 'Layers', 'Turn kinds of item on and off: moments, posts, film days, your to-dos, our work.'),
  c('calendar', 'calendar.legend', 'What the colours mean', 'The key to colours, dashed outlines and the arrow.'),
  c('calendar', 'calendar.grid', 'Your days', 'Tap anything to open it. Tick your own steps. Each day has a plus for a to-do.'),
  c('calendar', 'calendar.trayToggle', 'Unscheduled', 'Pieces with no post date yet. Drag one onto a day to schedule it.'),

  /* ── Content ───────────────────────────────────────────────── */
  c('content', 'content.review', 'Needs your review', 'Cuts waiting on you. Approve, or request changes with a note.'),
  c('content', 'content.counter', 'This month', 'How many pieces Blueprint is making this month and how many are live.', { types: ['artist'] }),
  c('content', 'content.deliveries', 'What we are finishing', 'Every delivery by competition, and how far along each one is.', { types: ['cheer-gym'] }),
  c('content', 'content.sides', 'My Content and Campaigns', 'Two sides: your own content, and what Blueprint makes for each moment. This switches between them.'),
  c('content', 'content.own.views', 'Ideas, Pipeline, Posted', 'Three views of your own content.'),
  c('content', 'content.own.newIdea', 'New idea', 'Drop an idea in before you lose it.'),
  c('content', 'content.own.board', 'Your board', 'Cards move left to right as they get made. Open one to see everything about it.'),
  c('content', 'content.campaigns.filters', 'Filters', 'Narrow the campaign pieces by media, who it waits on, moment or month.'),
  c('content', 'content.campaigns.lanes', 'One lane per moment', 'Each moment has its own lane, from plan to posted.'),

  /* ── Vault ─────────────────────────────────────────────────── */
  c('vault', 'vault.head', 'Your Content Vault', 'Every photo and clip of yours, synced from Drive.'),
  c('vault', 'vault.views', 'Ways in', 'Keepers, never posted, by moment and more.'),
  c('vault', 'vault.search', 'Search', 'Find by name, moment, tag or note.'),
  c('vault', 'vault.filtersToggle', 'Filters', 'Narrow by kind, orientation, moment, rating and more.'),
  c('vault', 'vault.select', 'Select', 'Pick several to star, tag, or use in a post.'),
  c('vault', 'vault.body', 'Your files', 'Tap one to see it large. Star the ones you love.'),

  /* ── Playbooks ─────────────────────────────────────────────── */
  c('playbooks', 'playbooks.intro', 'What a playbook is', 'How we plan a moment, step by step.'),
  c('playbooks', 'playbooks.audit', 'The Playbook Audit', 'Why your playbooks are built this way.'),
  c('playbooks', 'playbooks.pills', 'Your playbooks', 'Pick a playbook to read it.'),
  c('playbooks', 'playbooks.timeline', 'The steps', 'Each step: how far ahead, what it is, and whether it is yours or ours.'),
  c('playbooks', 'playbooks.request', 'Request a change', 'Ask us to change a step for you.'),
  c('playbooks', 'playbooks.requests', 'What you have asked for', 'Your requests and where each one stands.'),

  /* ── Reports ───────────────────────────────────────────────── */
  c('reports', 'reports.snapshot', 'Pick a month', 'Choose a report, and what to compare it to.'),
  c('reports', 'reports.documents', 'Documents', 'Your monthly reports and growth audits as PDFs, yours to keep.'),
  c('reports', 'reports.fromMason', 'From Mason', 'The note that goes with this month.'),
  c('reports', 'reports.headline', 'The headline', 'The four numbers that matter most this month.'),
  c('reports', 'reports.growthScore', 'Growth score', 'One score out of 40 for the month.'),
  c('reports', 'reports.platforms', 'By platform', 'Every number, platform by platform.'),
  c('reports', 'reports.detailLink', 'Go deeper', 'Detail opens a page for that platform, with a chart over time.'),
  c('reports', 'reports.back', 'Back to all reports', 'The way back to the overview.'),
  c('reports', 'reports.detail.tabs', 'Pick a number', 'Choose which number the chart shows.'),
  c('reports', 'reports.detail.chart', 'Over time', 'How that number has moved, report by report.'),
  c('reports', 'reports.detail.table', 'Every metric', 'Everything we track on this platform, with the change.'),

  /* ── Files ─────────────────────────────────────────────────── */
  c('files', 'files.brief', 'Brand brief', 'Your brand brief, to open or download.'),
  c('files', 'files.drive', 'Drive folder', 'Everything we shoot and cut for you.'),
  c('files', 'files.vault', 'Content Vault', 'A shortcut to your Vault.'),
  c('files', 'files.roadmap', 'Roadmap', 'The plan for your term.'),
];

/* ── reading the list ─────────────────────────────────────────── */

const BY_ID = new Map(TOUR_STEPS.map((s) => [`${s.audience}:${s.id}`, s]));

export const tourStep = (audience: TourAudience, id: string): TourStep | null =>
  BY_ID.get(`${audience}:${id}`) ?? null;

/** The walkthrough steps this client type could get on a page, in
 *  order. Whether each is really on the page is the engine's to find. */
export function tourSteps(audience: TourAudience, page: string, type?: ClientTypeId | null): TourStep[] {
  return TOUR_STEPS.filter((s) => s.audience === audience && s.page === page && !s.infoOnly
    && (!s.types || !type || s.types.includes(type)));
}

/** A step's words for one client type. */
export function tourText(step: TourStep, type?: ClientTypeId | null): TourText {
  const own = type ? step.byType?.[type] : undefined;
  return { title: own?.title ?? step.title, body: own?.body ?? step.body };
}

/* ── what is remembered about a person ────────────────────────── */

export type TourMode = 'page' | 'full';
export type TourStatus = 'started' | 'finished' | 'exited';

export interface TourRun {
  at: string;
  mode: TourMode;
  page: string;
  status: TourStatus;
  /** Where they stopped: the step, and "3 of 5". */
  step?: string;
  n?: number;
  of?: number;
}

export interface TourState {
  /** When the first-time prompt was shown. Shown once, ever. */
  prompted?: string;
  /** Every step this person has been shown. */
  seen: string[];
  /** The latest runs, newest last. */
  runs: TourRun[];
}

export const MAX_RUNS = 12;
export const emptyTour = (): TourState => ({ seen: [], runs: [] });

export type TourEvent =
  | { kind: 'prompted' }
  | { kind: 'seen'; seen: string[] }
  | { kind: 'start' | 'exit' | 'finish'; mode: TourMode; page: string; step?: string; n?: number; of?: number; seen: string[] };

const smallInt = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 99 ? v : undefined;

/** A request body, read strictly. Anything that is not a step of this
 *  audience's is dropped, so nothing a browser sends is stored as it
 *  came. Null means it was not an event at all. */
export function readTourEvent(body: Record<string, unknown>, audience: TourAudience): TourEvent | null {
  const known = (v: unknown): v is string => typeof v === 'string' && !!tourStep(audience, v);
  const seen = Array.isArray(body.seen) ? [...new Set(body.seen.filter(known))] : [];
  const kind = body.event;
  if (kind === 'prompted') return { kind };
  if (kind === 'seen') return seen.length ? { kind, seen } : null;
  if (kind !== 'start' && kind !== 'exit' && kind !== 'finish') return null;
  const mode = body.mode === 'full' ? 'full' : body.mode === 'page' ? 'page' : null;
  const pages = new Set(TOUR_STEPS.filter((s) => s.audience === audience).map((s) => s.page));
  if (!mode || typeof body.page !== 'string' || !pages.has(body.page)) return null;
  return {
    kind, mode, page: body.page, seen,
    ...(known(body.step) ? { step: body.step } : {}),
    ...(smallInt(body.n) !== undefined ? { n: smallInt(body.n) } : {}),
    ...(smallInt(body.of) !== undefined ? { of: smallInt(body.of) } : {}),
  };
}

/** One event applied. Pure: the same state and event give the same
 *  answer, which is what lets it be tested without a store. */
export function applyTourEvent(state: TourState, ev: TourEvent, at: string): TourState {
  const next: TourState = { ...state, seen: [...state.seen], runs: [...state.runs] };
  if (ev.kind === 'prompted') {
    if (!next.prompted) next.prompted = at;
    return next;
  }
  for (const id of ev.seen) if (!next.seen.includes(id)) next.seen.push(id);
  if (ev.kind === 'seen') return next;

  if (ev.kind === 'start') {
    next.runs.push({ at, mode: ev.mode, page: ev.page, status: 'started' });
  } else {
    const status: TourStatus = ev.kind === 'finish' ? 'finished' : 'exited';
    const done: TourRun = {
      at, mode: ev.mode, page: ev.page, status,
      ...(ev.step ? { step: ev.step } : {}),
      ...(ev.n !== undefined ? { n: ev.n } : {}),
      ...(ev.of !== undefined ? { of: ev.of } : {}),
    };
    // The run this ends is the one that was started; it is replaced
    // rather than followed, so one sitting is one line in HQ.
    const last = next.runs[next.runs.length - 1];
    if (last && last.status === 'started' && last.mode === ev.mode) next.runs[next.runs.length - 1] = { ...done, at: last.at };
    else next.runs.push(done);
  }
  next.runs = next.runs.slice(-MAX_RUNS);
  return next;
}

/** One line for HQ: where this person is with the tutorial. */
export function tourSummary(state: TourState, audience: TourAudience = 'client'): string {
  const last = state.runs[state.runs.length - 1];
  if (!last) return state.prompted ? 'Offered, not started' : 'Not offered yet';
  const what = last.mode === 'full' ? 'the full tutorial' : `the ${last.page} page`;
  if (last.status === 'finished') return `Finished ${what}`;
  if (last.status === 'started') return `Started ${what}`;
  const step = last.step ? tourStep(audience, last.step) : null;
  const where = last.n && last.of ? ` at step ${last.n} of ${last.of}` : '';
  return `Left ${what}${where}${step ? ` (${step.title}, ${step.page})` : ''}`;
}

/* ── the check ────────────────────────────────────────────────── */

/** Everything wrong between the list and the attributes found in the
 *  source. An empty answer is a pass. */
export function tourProblems(anchors: string[], launched = TOUR_LAUNCHED, steps = TOUR_STEPS): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  for (const s of steps) {
    const key = `${s.audience}:${s.id}`;
    if (ids.has(key)) out.push(`Two steps share the id ${s.id}.`);
    ids.add(key);
  }
  const have = new Set(anchors);
  const named = new Set(steps.map((s) => s.id));
  for (const s of steps) {
    if (!have.has(s.id)) out.push(`Step ${s.id} (${s.page}) has no data-tour="${s.id}" anywhere: its feature was moved or removed.`);
  }
  for (const a of have) {
    if (!named.has(a)) out.push(`data-tour="${a}" has no step in the registry.`);
  }
  for (const audience of ['client', 'hq'] as const) {
    if (!launched[audience]) continue;
    const words = TOUR_WORDS[audience];
    if (isPlaceholder({ title: words.promptTitle, body: words.promptBody })) {
      out.push(`The ${audience} tutorial is switched on but its first-time prompt is still placeholder text.`);
    }
    for (const s of steps.filter((x) => x.audience === audience)) {
      const texts = [{ title: s.title, body: s.body },
        ...Object.values(s.byType ?? {}).map((t) => ({ title: t?.title ?? s.title, body: t?.body ?? s.body }))];
      if (texts.some(isPlaceholder)) out.push(`The ${audience} tutorial is switched on but step ${s.id} is still placeholder text.`);
    }
  }
  return out;
}
