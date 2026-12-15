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

   A step with `info` also has an "i" beside it, which is put where
   the feature calls tourSlot('home.todos'). An `infoOnly` one has
   nothing else: it is never part of the walkthrough.

   `npm run test:tour` holds this list and the attributes together:
   a step with no attribute, an attribute with no step, an "i" with no
   place to go, and a launch switch turned on over placeholder words
   all fail it.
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
  client: true,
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
  /** The side of its tab it lives on, where a tab has two (Content:
   *  'own' or 'campaigns'). The tutorial switches to that side itself
   *  before showing the step, and switches back when it ends. */
  side?: string;
  /** Only these client types get it. Absent means every type. */
  types?: ClientTypeId[];
  /** Different words for one client type. Whatever is left out falls
   *  back to the title and body above. */
  byType?: Partial<Record<ClientTypeId, Partial<TourText>>>;
  /** Gets a small "i" beside the feature, which opens this step on
   *  its own at any time. The "i" goes where the feature says, with
   *  tourSlot('<id>'): in its heading, or beside the thing itself,
   *  never inside a link or a button. */
  info?: boolean;
  /** Not part of the walkthrough: the "i" is the only way to it. */
  infoOnly?: boolean;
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
    promptTitle: 'Take a quick tour',
    promptBody: 'A short walkthrough of each tab and what you can do in it. Leave any time, and replay it from your menu whenever you like.',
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

const c = (page: string, id: string, title: string, body: string, more: Partial<TourStep> = {}): TourStep =>
  ({ id, audience: 'client', page, title, body, ...more });

/** A feature with an "i" and no step in the walkthrough. */
const i = (page: string, id: string, title: string, body: string, more: Partial<TourStep> = {}): TourStep =>
  c(page, id, title, body, { info: true, infoOnly: true, ...more });

export const TOUR_STEPS: TourStep[] = [
  /* ── Home ──────────────────────────────────────────────────── */
  c('home', 'shell.nav', 'Your tabs',
    'These tabs hold everything. They sit down the side on a computer and along the bottom on a phone.'),
  c('home', 'home.term', 'Your term',
    'Where you are in your term with Blueprint: the month you are in, the dates, and how far through you are.', { info: true }),
  c('home', 'home.goals', 'Your 90-day goals',
    'What you are working toward this term and how close you are to each goal, with the days left.', { info: true }),
  c('home', 'home.kpis', 'Your numbers',
    'Headline numbers from your latest report, with the change since the one before. Open any card for the detail in Reports.', { info: true }),
  c('home', 'home.todos', 'Your to-dos',
    'Everything that is on you in the next two weeks. Tick one off when it is done, or open it for the details.', { info: true }),
  c('home', 'home.todos.add', 'Add your own to-do',
    'Add anything you want to keep track of. A date, a moment and a note are optional. Blueprint can see it too.'),
  c('home', 'home.comingUp', 'Coming up from Blueprint',
    'What Blueprint is working on for you in the next two weeks, so you always know what is on the way.', { info: true }),
  c('home', 'shell.account', 'Your menu',
    'Turn on notifications, replay this tutorial for any page, or log out.'),

  /* ── Calendar ──────────────────────────────────────────────── */
  c('calendar', 'calendar.views', 'Three ways to look',
    'Month, Week and Agenda all show the same plan. Agenda is a simple day-by-day list.'),
  c('calendar', 'calendar.adds', 'Add a to-do or a moment',
    'Add a to-do of your own, or add a moment. A moment is anything with a date, like a show or a release. You can plan it with a playbook.', { byType: { 'cheer-gym': { body: 'Add a to-do of your own, or add a moment. A moment is anything with a date, like a competition or a showcase. You can plan it with a playbook.' } } }),
  c('calendar', 'calendar.quickViews', 'Quick views',
    'Shortcuts to the views you will use most: Everything, Content only, My week and Campaigns.'),
  c('calendar', 'calendar.layers', 'Show or hide layers',
    'Turn each kind of item on or off: moments, Blueprint\'s posts, your posts, film days, your to-dos and Blueprint\'s work.'),
  c('calendar', 'calendar.legend', 'What the colours mean',
    'Open the ? for a key to the colours, the dashed outlines and the other marks on the calendar.'),
  c('calendar', 'calendar.grid', 'Your days',
    'Open anything to see its details. Tick off your own steps and to-dos, or use the + on a day to add a to-do. On a computer, drag your items to a new day.'),
  c('calendar', 'calendar.trayToggle', 'Unscheduled',
    'Ideas and planned pieces with no post date yet. Open the tray and drag one onto a day to schedule it.'),

  /* ── Content ───────────────────────────────────────────────── */
  c('content', 'content.review', 'Needs your review',
    'Cuts that are waiting on you. Watch each one, then Approve it or Request changes with a note on what to fix.', { info: true }),
  c('content', 'content.counter', 'This month\'s pieces',
    'How many pieces Blueprint is making for you this month and how many are live. Open it to see each one.', { types: ['artist'], info: true }),
  c('content', 'content.deliveries', 'What we are finishing',
    'Every delivery for each competition and how far along it is, from To shoot through to Delivered.', { types: ['cheer-gym'], info: true }),
  c('content', 'content.sides', 'Two sides of Content',
    'My Content is your own ideas and posts. Campaigns is what Blueprint makes for each moment. This tutorial covers My Content first, then Campaigns.'),
  c('content', 'content.own.views', 'Ideas, Pipeline, Posted',
    'Ideas is where everything starts. Pipeline follows a piece from planned to posted. Posted is your archive.', { side: 'own' }),
  c('content', 'content.own.newIdea', 'New idea',
    'Capture an idea as soon as you have it. Give it a title and a bucket. Dates are optional.', { side: 'own' }),
  c('content', 'content.own.board', 'Your board',
    'Open a card for everything about that piece. On a computer, drag cards between columns. On a phone, use Move to.', { side: 'own' }),
  c('content', 'content.campaigns.filters', 'Find a piece',
    'Narrow the board by media, who it is waiting on, who posts it, moment or month. Or search by title.', { side: 'campaigns' }),
  c('content', 'content.campaigns.lanes', 'One lane per moment',
    'Each moment has its own lane. Its pieces move through five stages: Plan, Make, Review, Ready and Posted.', { side: 'campaigns' }),

  /* ── Vault ─────────────────────────────────────────────────── */
  c('vault', 'vault.head', 'Your Content Vault',
    'Every photo and clip you own, in one place. It stays in step with your Drive folder.'),
  c('vault', 'vault.views', 'Ways to browse',
    'Shortcuts into your files, like Keepers, Never posted and Vertical video. By moment groups files by the moment they came from.'),
  c('vault', 'vault.search', 'Search',
    'Find a file by its name, moment, tag or note.'),
  c('vault', 'vault.filtersToggle', 'Filters',
    'Narrow down by photo or video, orientation, moment, rating, tag, and whether a file has been used.'),
  c('vault', 'vault.select', 'Select several',
    'Pick more than one file to star them, tag them, or turn them into a post idea in one go.'),
  c('vault', 'vault.body', 'Your files',
    'Open any file to see it full size and add tags or notes. Star the ones you love.'),

  /* ── Playbooks ─────────────────────────────────────────────── */
  c('playbooks', 'playbooks.intro', 'What a playbook is',
    'A playbook is the step-by-step plan Blueprint runs for a kind of moment, like a release or a show. This tab shows yours.', { byType: { 'cheer-gym': { body: 'A playbook is the step-by-step plan Blueprint runs for a kind of moment, like a competition or a showcase. This tab shows yours.' } } }),
  c('playbooks', 'playbooks.audit', 'The Playbook Audit',
    'The thinking behind your playbooks and why they are built this way. View it here or download it.', { info: true }),
  c('playbooks', 'playbooks.pills', 'Pick a playbook',
    'Choose a playbook to read it. The number is how many steps it has.'),
  c('playbooks', 'playbooks.timeline', 'The steps',
    'Each step shows how far ahead it happens, what it is and why, and whether it is yours or Blueprint\'s. Changed for you marks a step adjusted for you.'),
  c('playbooks', 'playbooks.request', 'Request a change',
    'Want a step done differently? Tell Blueprint what you would change. Nothing changes until it is approved.'),
  c('playbooks', 'playbooks.requests', 'Your requests',
    'Every change you have asked for and where it stands: waiting, approved or declined.', { info: true }),

  /* ── Reports ───────────────────────────────────────────────── */
  c('reports', 'reports.snapshot', 'Pick a month',
    'Choose which report to look at and what to compare it with. It starts on your latest month against the one before.'),
  c('reports', 'reports.documents', 'Yours to keep',
    'Your reports and growth audits as PDFs you can open and keep.', { info: true }),
  c('reports', 'reports.fromMason', 'From Mason',
    'A written note on the month in plain words: what went well and what to watch.'),
  c('reports', 'reports.headline', 'The headline',
    'The numbers that matter most, each with the change since the report you are comparing to.', { info: true }),
  c('reports', 'reports.growthScore', 'Growth score',
    'One score out of 40 that sums up where your growth stands.', { info: true }),
  c('reports', 'reports.platforms', 'Platform by platform',
    'Every number tracked for each platform. A pill shows the change. Baseline means it is your starting point.', { info: true }),
  c('reports', 'reports.detailLink', 'Go deeper',
    'Open Detail for a platform\'s own page, with a chart over time and every metric. Replay the tutorial there to be walked through it.'),
  c('reports', 'reports.back', 'Back to all reports',
    'Returns you to the overview of every platform.'),
  c('reports', 'reports.detail.tabs', 'Pick a number',
    'Choose which number the chart shows.'),
  c('reports', 'reports.detail.chart', 'Over time',
    'How that number has moved from report to report. On a computer, hover over the line for the exact figures.'),
  c('reports', 'reports.detail.table', 'Every metric',
    'Everything tracked on this platform, with its value and the change.'),

  /* ── Files ─────────────────────────────────────────────────── */
  c('files', 'files.brief', 'Your brand brief',
    'The guide to your brand that Blueprint works from. Open it any time you are making something yourself.'),
  c('files', 'files.drive', 'Your Drive folder',
    'Your shared folder with Blueprint: the footage you send in and the finished content that comes back.'),
  c('files', 'files.vault', 'Content Vault',
    'A shortcut to your Vault, where every photo and clip is sorted and searchable.'),
  c('files', 'files.roadmap', 'Your roadmap',
    'The plan for your term with Blueprint and where it is heading.'),
  /* ── info icons only: not steps of the walkthrough ─────────── */
  i('home', 'home.todos.tally', 'This week\'s tally',
    'How many of this week\'s to-dos you have ticked off.'),
  i('home', 'home.todos.markPosted', 'Mark as posted',
    'Posted this one yourself? Mark it here and add the link if you have it.'),
  i('home', 'home.announcement', 'A note from Blueprint',
    'News or a heads-up from Blueprint. Close it once you have read it.'),
  i('home', 'shell.install', 'Add to your home screen',
    'Puts Blueprint on your phone like an app, so it opens in one tap and can send you notifications.'),
  i('home', 'shell.tier', 'Your plan',
    'The Blueprint plan you are on.'),
  i('home', 'notify.kinds', 'What you hear about',
    'Choose what Blueprint tells you about: content to review, progress on your content, your monthly report, and new photos or video.'),
  i('calendar', 'calendar.filters', 'Filters',
    'Narrow the calendar to certain buckets, one campaign, or a status like Planned or Posted.'),
  i('calendar', 'calendar.more', 'More on this day',
    'This day has more than fits. Open it to see everything, grouped by kind.'),
  i('calendar', 'drawer.ours', 'This one is Blueprint\'s',
    'Blueprint handles this item, so you cannot move it or tick it off. It is here so you can see what is coming.'),
  i('calendar', 'drawer.move', 'Move it',
    'Pick a new date. If this is a moment, its steps move with it, and you confirm before anything changes.'),
  i('calendar', 'drawer.notes', 'Your notes',
    'Blueprint needs your input on this step. Type it here and it saves as you go.'),
  i('calendar', 'drawer.plan', 'Plan it with a playbook',
    'Pick a playbook and its steps are laid out on your calendar. You see every step before anything is created.'),
  i('content', 'card.status', 'Status',
    'Where this piece is right now. You can move your own pieces. Blueprint moves the rest.'),
  i('content', 'card.caption', 'Caption and on-screen text',
    'The words that go with the post and on the video. Your edits save when you leave the box.'),
  i('content', 'card.links', 'Footage and post links',
    'Footage link is where the raw files are. Post link is the live post once it is up.'),
  i('content', 'card.feedback', 'Notes',
    'The back-and-forth on this piece between you and Blueprint. Add a note any time.'),
  i('content', 'card.more', 'More about this piece',
    'The details: dates, campaign, bucket, platforms, format and shoot code.'),
  i('content', 'card.addFootage', 'Add footage',
    'Filmed it? Paste the link to your footage here so Blueprint can start the edit.'),
  i('content', 'card.markPosted', 'Mark as posted',
    'Once you have posted it, mark it here and add the link if you have one.'),
  i('content', 'content.card.filmed', 'I filmed it',
    'Use this once you have filmed, so Blueprint knows the footage is on its way.'),
  i('content', 'card.slides', 'Slides',
    'Move through each slide of the post with the arrows or a swipe. Tap a video to play it.'),
  i('content', 'content.own.search', 'Search',
    'Find a piece by its title or shoot code.'),
  i('content', 'content.own.bucket', 'Buckets',
    'Buckets are your content categories. Pick one to see only that kind.'),
  i('vault', 'vault.viewer.actions', 'Star, use or open',
    'Star a file you love, turn it into a post idea, or open the original file.'),
  i('vault', 'vault.use', 'Use in a post',
    'Creates a new idea in Content with the files you picked as its slides, in the order you picked them.'),
  i('vault', 'vault.viewer.tags', 'Tags',
    'Add your own tags so files are easy to find later. Type one and press Enter.'),
  i('vault', 'vault.viewer.notes', 'Notes',
    'Anything worth remembering about this file. It saves when you leave the box.'),
  i('vault', 'vault.byMoment', 'From this moment',
    'How many photos, vertical videos and horizontal videos you have from this moment.'),
  i('playbooks', 'playbooks.changed', 'Changed for you',
    'This step is different from the standard playbook because it was adjusted for you.'),
  i('playbooks', 'apply.moment', 'Which moment',
    'Pick the moment you are planning, or create a new one.'),
  i('playbooks', 'apply.books', 'Choose playbooks',
    'The usual playbooks for this kind of moment are already ticked. Add or remove any.'),
  i('playbooks', 'apply.preview', 'Preview',
    'Every step that will be created, with its date and whether it is yours or Blueprint\'s. Nothing is created until you confirm.'),
  i('reports', 'reports.shows', 'Your shows',
    'Tickets sold at each show, with your average and your best night.'),
  i('reports', 'reports.showsDetail', 'Every show',
    'Ticket sales for every show, and how they have moved over time.'),
  i('reports', 'reports.baselineNote', 'Your baseline',
    'Your first report is the starting point. Changes show from your second report on.'),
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

/** The steps that carry an "i" beside their feature. */
export function tourInfoSteps(audience: TourAudience, type?: ClientTypeId | null): TourStep[] {
  return TOUR_STEPS.filter((s) => s.audience === audience && s.info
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

/** Everything wrong between the list and what is in the source: the
 *  attributes, and the places for an "i" when those are given. An
 *  empty answer is a pass. */
export function tourProblems(
  anchors: string[], launched = TOUR_LAUNCHED, steps = TOUR_STEPS, slots?: string[],
): string[] {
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
  if (slots) {
    const places = new Set(slots);
    for (const s of steps) {
      if (s.info && !places.has(s.id)) out.push(`Step ${s.id} (${s.page}) has an "i" but no tourSlot('${s.id}') anywhere to put it.`);
    }
    for (const at of places) {
      if (!steps.some((s) => s.id === at && s.info)) out.push(`tourSlot('${at}') has no step in the registry that carries an "i".`);
    }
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
