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
  /** Also the anchor, unless `anchor` names another: the element
   *  carries data-tour="<id>". */
  id: string;
  /** The attribute to look for when it is not the id. HQ shows many
   *  of the things a client sees (the calendar's views, a card's
   *  status), and those already carry the client step's name. One
   *  element, one attribute, a step for each audience. */
  anchor?: string;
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

/** The attribute a step is found by. */
export const tourAnchor = (s: Pick<TourStep, 'id' | 'anchor'>): string => s.anchor ?? s.id;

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
    promptTitle: 'Tour Blueprint HQ',
    promptBody: 'A walkthrough of each tab and what you can do in it. Leave any time, and replay it for any page whenever you like.',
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

/** An HQ step. Its page is a tab, or one of the two pages a tab
 *  opens: 'client' (one client) and 'vaultClient' (one client's
 *  Vault). Each of those has its own short tutorial, and the full
 *  one covers the eight tabs only. */
const h = (page: string, id: string, title: string, body: string, more: Partial<TourStep> = {}): TourStep =>
  ({ id, audience: 'hq', page, title, body, ...more });

/** An HQ feature with an "i" and no step in the walkthrough. */
const hi = (page: string, id: string, title: string, body: string, more: Partial<TourStep> = {}): TourStep =>
  h(page, id, title, body, { info: true, infoOnly: true, ...more });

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
  c('calendar', 'calendar.legend', 'What the colors mean',
    'Open the ? for a key to the colors, the dashed outlines and the other marks on the calendar.'),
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
  c('reports', 'reports.fromMason', 'From Blueprint',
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
  i('files', 'files.storage', 'Where your footage lives',
    'Tell Blueprint where you keep your footage, so your setup can be built around it.'),
  c('files', 'files.roadmap', 'Your roadmap',
    'The plan for your term with Blueprint and where it is heading.'),
  /* ── info icons only: not steps of the walkthrough ─────────── */
  i('home', 'home.todos.markPosted', 'Mark as posted',
    'Posted this one yourself? Mark it here and add the link if you have it.'),
  i('home', 'shell.install', 'Add to your home screen',
    'Puts Blueprint on your phone like an app, so it opens in one tap and can send you notifications.'),
  i('home', 'shell.tier', 'Your plan',
    'The Blueprint plan you are on.'),
  i('home', 'notify.kinds', 'What you hear about',
    'Choose what Blueprint tells you about: content to review, progress on your content, your monthly report, and new photos or video.'),
  i('calendar', 'calendar.filters', 'Filters',
    'Narrow the calendar to certain buckets, one campaign, or a status like Planned or Posted.'),
  i('calendar', 'calendar.weekStart', 'Week starts on',
    'Choose which day your calendar week starts on. This device remembers your choice.'),
  i('calendar', 'calendar.more', 'More on this day',
    'This day has more than fits. Open it to see everything, grouped by kind.'),
  i('calendar', 'drawer.ours', 'This one is Blueprint\'s',
    'Blueprint handles this item, so you cannot move it or tick it off. It is here so you can see what is coming.'),
  i('calendar', 'drawer.move', 'Move it',
    'Pick a new date. If this is a moment, its steps move with it, and you confirm before anything changes.'),
  i('calendar', 'drawer.delete', 'Delete this moment',
    'For a moment that is not happening. It removes the moment and every step still open. Finished work stays, marked "Moment deleted".'),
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
  i('vault', 'vault.rate', 'Rate it',
    'Rate a file the first time you open it. Rated files leave Unsorted, so your Vault gets more useful every time.'),
  i('vault', 'vault.noMoment', 'No moment yet',
    'Files that are not linked to a moment. Open one and pick the moment it came from.'),
  i('vault', 'vault.rename', 'Rename a moment',
    'Change the name a group of files goes by. Every file in it follows, and nothing in your Drive is renamed.'),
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
  i('reports', 'reports.followersPer1k', 'Followers per 1K views',
    'New followers for every 1,000 views. It shows how well your content turns viewers into followers, not just how far it travels.'),

  /* HQ, Today: the walkthrough */
  h('today', 'hq.shell.nav', 'Your tabs',
    'Eight tabs run the agency. They sit down the side on a computer and scroll sideways along the bottom on a phone.'),
  h('today', 'hq.shell.search', 'Search everything',
    'Find any client, moment, step or piece of content from any tab. Type two letters or more.'),
  h('today', 'hq.today.strip', 'The next two weeks',
    'Every client\'s moments in the next 14 days. Open one to go straight to that client\'s calendar.', { info: true }),
  h('today', 'hq.today.added', 'Added by a client',
    'Moments and steps a client added from their portal. Confirm or skip each one before it joins the plan.', { info: true }),
  h('today', 'hq.today.owed', 'Posts this month',
    'One chip per client: posted out of planned. Red means the month is under 15 or over 25.', { info: true }),
  h('today', 'hq.today.filters', 'Whose work',
    'Show only what is on you, only what is on clients, or everything.'),
  h('today', 'hq.today.clients', 'One client at a time',
    'Narrow the list to one client or a few. The number beside each name is how much is due. It goes back to All on a reload.'),
  h('today', 'hq.today.rows', 'What is due',
    'Everything overdue, due today and due this week. Tick a row off when it is done, or use the clock to snooze or skip it.'),

  /* HQ, Clients: the walkthrough */
  h('clients', 'hq.clients.cards', 'One card per client',
    'Every client who is Onboarding or Active. Open a card for that client\'s page.'),
  h('clients', 'hq.clients.health', 'Health dot',
    'Green, amber or red at a glance. When it is not green, the main reason is written on the card.'),
  h('clients', 'hq.clients.term', 'Term bar',
    'Which month of their term the client is in and how far through it they are.'),
  h('clients', 'hq.clients.next', 'Next moment',
    'Their next moment and how many days away it is. If nothing is booked, it says so.'),
  h('clients', 'hq.clients.stats', 'The numbers',
    'Overdue on Blueprint, overdue on them, posts this week, this month\'s total and their last report.'),

  /* HQ, One client: the walkthrough */
  h('client', 'hq.client.viewAs', 'View as client',
    'Opens their portal exactly as they see it. Anything you change there is saved as Blueprint\'s.'),
  h('client', 'hq.client.facts', 'Where they are',
    'Stage, tier, monthly rate and term, plus what is overdue on each side.', { info: true }),
  h('client', 'hq.client.links', 'Links',
    'Their folders, brand kit and socials in one place. This is also where their brand brief is uploaded.'),
  h('client', 'hq.client.waiting', 'What we are waiting on',
    'The client\'s open steps, soonest first. Use it when you follow up with them.', { info: true }),
  h('client', 'hq.client.todos', 'To-dos',
    'To-dos added by hand, by you or by them. Anything you add here shows on their Home.', { info: true }),
  h('client', 'hq.client.content', 'Their content',
    'The content board for this client only, with a switch to the ideas and posts they run themselves.'),
  h('client', 'hq.client.reports', 'Reports',
    'Each month\'s report for this client: still a draft, or published with its PDF.'),

  /* HQ, Calendar: the walkthrough */
  h('calendar', 'hq.calendar.who', 'Which clients',
    'Show every client or any set of them. Each dot is the color on that client\'s items. Content uses the same choice, and it is remembered.'),
  h('calendar', 'hq.calendar.views', 'Three ways to look',
    'Month, Week and Agenda all show the same plan. A phone opens on Agenda.', { anchor: 'calendar.views' }),
  h('calendar', 'hq.calendar.quickViews', 'Quick views',
    'Shortcuts to the views you will use most: Everything, Content only, My week and Campaigns.', { anchor: 'calendar.quickViews' }),
  h('calendar', 'hq.calendar.layers', 'Show or hide layers',
    'Turn each kind of item on or off. No piece yet shows steps that still need a post made for them.', { anchor: 'calendar.layers' }),
  h('calendar', 'hq.calendar.grid', 'The days',
    'Open anything for its details and tick steps off. On a computer, drag an item to a new day. Dragging a moment moves its whole campaign and asks first.', { anchor: 'calendar.grid' }),
  h('calendar', 'hq.calendar.addStep', 'Add a step',
    'The + on a day adds a step by hand for any client, on that date.'),
  h('calendar', 'hq.calendar.tray', 'Unscheduled',
    'Pieces with no post date yet. Drag one onto a day to schedule it.', { anchor: 'calendar.trayToggle' }),
  h('calendar', 'hq.calendar.legend', 'What the marks mean',
    'Open the ? for a key to the colors, the dashed outlines and the arrow.', { anchor: 'calendar.legend' }),

  /* HQ, Content: the walkthrough */
  h('content', 'hq.content.who', 'Which clients',
    'The same client filter as Calendar. Change it in either place.'),
  h('content', 'hq.content.counter', 'The month\'s count',
    'Each client\'s pieces planned and posted against the 15 to 25 a month. Open the line to see every piece.', { anchor: 'content.counter', info: true }),
  h('content', 'hq.content.deliveries', 'Deliveries',
    'Photo sets and footage batches owed, grouped by competition. Add one, move its stage or add its link.', { anchor: 'content.deliveries', info: true }),
  h('content', 'hq.content.filters', 'Find a piece',
    'Narrow the board by media, who it is waiting on, who posts it, moment or month. Or search by title.', { anchor: 'content.campaigns.filters' }),
  h('content', 'hq.content.lanes', 'One lane per moment',
    'Each moment has its own lane. Its pieces move through five stages: Plan, Make, Review, Ready and Posted.', { anchor: 'content.campaigns.lanes' }),
  h('content', 'hq.content.cards', 'Cards',
    'Open a card for everything about that piece. Drag it between stages on a computer, or use Move to on a phone.'),

  /* HQ, Vault: the walkthrough */
  h('vault', 'hq.vault.clients', 'One card per client',
    'Every client\'s Vault and how it is doing.'),
  h('vault', 'hq.vault.state', 'Sync state',
    'When this Vault last matched the client\'s Drive folder, and whether anything went wrong.', { info: true }),
  h('vault', 'hq.vault.stats', 'The numbers',
    'Files, keepers, unsorted, files that need a moment, and files missing from Drive.'),
  h('vault', 'hq.vault.sync', 'Sync now',
    'Brings in whatever is new in Drive. Nothing in Drive is ever changed.'),
  h('vault', 'hq.vault.open', 'Open',
    'Goes into that client\'s Vault.'),

  /* HQ, One client's Vault: the walkthrough */
  h('vaultClient', 'hq.vault.views', 'Ways to browse',
    'Shortcuts into the files, like Keepers, Unsorted, By moment and Needs a moment.', { anchor: 'vault.views' }),
  h('vaultClient', 'hq.vault.search', 'Search',
    'Find a file by its name, moment, tag or note.', { anchor: 'vault.search' }),
  h('vaultClient', 'hq.vault.filters', 'Filters',
    'Narrow down by kind, orientation, moment, rating, source, tag, and whether a file is used or held.', { anchor: 'vault.filtersToggle' }),
  h('vaultClient', 'hq.vault.select', 'Select several',
    'Pick more than one file to star, tag, rate, set a moment, hold, or use in a post.', { anchor: 'vault.select' }),
  h('vaultClient', 'hq.vault.files', 'The files',
    'Open any file to see it large and change everything about it.', { anchor: 'vault.body' }),
  h('vaultClient', 'hq.vault.needs', 'Needs a moment',
    'Files the sync could not place. Confirm the suggestion, type the right moment, or say there is none.', { side: 'needs-show', info: true }),
  h('vaultClient', 'hq.vault.announce', 'Announce delivery',
    'Tells the client their media from this moment is ready. It sends a notification to their phone, so use it once everything is in.', { side: 'shows' }),

  /* HQ, Playbooks: the walkthrough */
  h('playbooks', 'hq.playbooks.types', 'Client types',
    'Artists and cheer gyms each have their own set of playbooks. Switch between them here.'),
  h('playbooks', 'hq.playbooks.showing', 'Whose version',
    'See the master as it is, or the version one client gets with their changes applied.'),
  h('playbooks', 'hq.playbooks.pills', 'Pick a playbook',
    'Choose a playbook to open it. The number is how many steps it has.', { anchor: 'playbooks.pills' }),
  h('playbooks', 'hq.playbooks.timeline', 'The steps',
    'Every step in order. Editing one changes it for every client on that playbook, and you confirm before it saves.'),
  h('playbooks', 'hq.playbooks.apply', 'Apply to a moment',
    'Lays a playbook\'s steps onto a moment. You see every step and date before anything is created.'),
  h('playbooks', 'hq.playbooks.review', 'Changes to review',
    'Master changes that have not reached running campaigns yet. Pick which ones to apply.', { info: true }),
  h('playbooks', 'hq.playbooks.new', 'New playbook',
    'Start one with a name, a kind of moment and its first step.'),

  /* HQ, Pipeline: the walkthrough */
  h('pipeline', 'hq.pipeline.totals', 'The totals',
    'Monthly revenue from active clients, what is out in proposals, and how many of the three client spots are filled.', { info: true }),
  h('pipeline', 'hq.pipeline.new', 'New lead',
    'Add a lead with where they came from and the next action to take.'),
  h('pipeline', 'hq.pipeline.stages', 'Stages',
    'Lead through to Active, then Paused and Ended. Each column is sorted by next action date.'),
  h('pipeline', 'hq.pipeline.card', 'A card',
    'Rate, tier, source and the next action. The date turns red when it is late.'),
  h('pipeline', 'hq.pipeline.drag', 'Move a stage',
    'Drag a card to its new stage. This works on a phone too.'),
  h('pipeline', 'hq.pipeline.edit', 'Edit',
    'Change the next action, its date or the stage. A next action that is due shows up on Today.'),

  /* HQ, Reports: the walkthrough */
  h('reports', 'hq.reports.drafts', 'Drafts',
    'Months that are not published yet. Each one lists what is still missing.', { info: true }),
  h('reports', 'hq.reports.preview', 'Preview',
    'Opens the report exactly as it will print. Check it before you publish.'),
  h('reports', 'hq.reports.publish', 'Publish',
    'Puts the month in the client\'s portal, emails them and notifies their phone. The email cannot be taken back.'),
  h('reports', 'hq.reports.published', 'Published',
    'The last 24 months that went out, and whether each one\'s email is on record.'),
  h('reports', 'hq.reports.audits', 'Growth audits',
    'Audits for clients and prospects. Preview one or generate its PDF.'),
  h('reports', 'hq.reports.covers', 'Cover photos',
    'The photo each client\'s report prints with. Red means it would print without one.', { info: true }),

  /* HQ, Today: info icons */
  hi('today', 'hq.today.groupBy', 'Group by',
    'Sort by date, or by campaign to read each rollout as one list. Remembered on this browser.'),
  hi('today', 'hq.today.snooze', 'Snooze or skip',
    'Push a row to tomorrow, next week or a date you pick. Or mark it as skipped.'),
  hi('today', 'hq.today.previews', 'Previews to fix',
    'Drive files the portal could not make a preview of, with the reason. Open the file or try again.'),
  hi('today', 'hq.shell.notifications', 'Notifications',
    'Turn notifications on or off for this device and choose which kinds you get.', { anchor: 'notify.kinds' }),

  /* HQ, One client: info icons */
  hi('client', 'hq.clients.rate', 'Rate step-up',
    'How many days until this client\'s rate goes up.'),
  hi('client', 'hq.client.why', 'Why this color',
    'Every reason behind the health dot, not just the main one.'),
  hi('client', 'hq.client.brief', 'Brand brief',
    'Upload or replace the PDF, paste a link instead, or remove it. It shows in the client\'s Files tab.'),
  hi('client', 'hq.client.comingUp', 'Coming up',
    'The next 14 items on this client\'s calendar.'),
  hi('client', 'hq.client.tutorial', 'Tutorial progress',
    'Who at this client has been offered the tutorial, and where each person stopped.'),

  /* HQ, Calendar: info icons */
  hi('calendar', 'hq.calendar.filters', 'Filters',
    'Narrow the calendar by bucket, campaign or status.', { anchor: 'calendar.filters' }),
  hi('calendar', 'hq.calendar.weekStart', 'Week starts on',
    'Choose which day the calendar week starts on. This device remembers it, and it is separate from each client\'s own choice.', { anchor: 'calendar.weekStart' }),
  hi('calendar', 'hq.calendar.clash', 'Busy day',
    'Two clients are both busy on this day. Check before you add more to it.'),
  hi('calendar', 'hq.calendar.move', 'Moving a moment',
    'Moving a moment asks first and shows how many open steps it has. Move them and their pieces with it, or move only the moment.'),
  hi('calendar', 'hq.drawer.title', 'Edit in place',
    'Select the title, brief or notes to change them. Your edit saves straight to Notion.'),
  hi('calendar', 'hq.drawer.brief', 'Brief',
    'What the step is meant to be, in plain words. The client can read this.'),
  hi('calendar', 'hq.drawer.internal', 'Notes (internal)',
    'Notes for Blueprint only. The client never sees these.'),
  hi('calendar', 'hq.drawer.clientNotes', 'Their notes',
    'What the client wrote on a step that asks for their input.'),
  hi('calendar', 'hq.drawer.feeds', 'Pieces this feeds',
    'For a film session: the pieces this footage is for.'),
  hi('calendar', 'hq.drawer.skip', 'Mark as skipped',
    'Takes the step off the plan, along with any pieces still Planned for it. You get a few seconds to undo.'),
  hi('calendar', 'hq.drawer.vault', 'In the Vault',
    'The files linked to this moment, and which kinds are still missing.'),
  hi('calendar', 'hq.drawer.delete', 'Delete step',
    'Only for steps added by hand. It asks before deleting.'),
  hi('calendar', 'hq.addStep.kind', 'Kind, and who does it',
    'These two choices decide whose list the step lands on and whether it creates a post.'),

  /* HQ, Content: info icons */
  hi('content', 'hq.content.missing', 'Create missing pieces',
    'Creates the pieces that steps still owe, for the months you pick.'),
  hi('content', 'hq.content.trim', 'Trim or move',
    'The month is over the cap. This suggests what to cut or move to another date.'),
  hi('content', 'hq.content.addPiece', 'Add a piece',
    'The month is short. Add a piece with a title, a type and a post date.'),
  hi('content', 'hq.content.ownToggle', 'Client\'s own content',
    'Adds each client\'s own posts to the board as one more lane.'),
  hi('content', 'hq.card.editLink', 'Edit link',
    'Paste the link to the cut. A Drive file becomes a preview the client can watch in their portal.'),
  hi('content', 'hq.card.status', 'Status',
    'Moves the piece along. Ready for Review puts it in front of the client to approve.', { anchor: 'card.status' }),
  hi('content', 'hq.card.slides', 'Slides',
    'Builds a carousel or story sequence. Paste the links, then drag them into order.'),
  hi('content', 'hq.card.thread', 'Feedback',
    'The notes between Blueprint and the client on this piece. They can read everything written here.', { anchor: 'card.feedback' }),

  /* HQ, One client's Vault: info icons */
  hi('vaultClient', 'hq.vault.notices', 'Folder warnings',
    'A Drive folder is not shared, not found or not set. The sync cannot read it until that is fixed.'),
  hi('vaultClient', 'hq.vault.rating', 'Rating',
    'Rate or star a file and it counts as a keeper and leaves Unsorted.'),
  hi('vaultClient', 'hq.vault.hold', 'Hold for',
    'Puts a file aside for a post that is coming, so it does not get used twice.'),
  hi('vaultClient', 'hq.vault.unreleased', 'Unreleased',
    'Marks a file that has music in it that is not out yet.'),
  hi('vaultClient', 'hq.vault.use', 'Use in a post',
    'Creates a new idea in Content with the picked files as its slides, in the order you picked them.', { anchor: 'vault.use' }),

  /* HQ, Playbooks: info icons */
  hi('playbooks', 'hq.playbooks.audit', 'Playbook Audit',
    'The general PDF every artist sees, plus custom ones per client. View, download or replace them here.', { anchor: 'playbooks.audit' }),
  hi('playbooks', 'hq.playbooks.overrides', 'A client\'s overrides',
    'This client\'s approved changes, drafts and requests. Shows when a client is picked.'),
  hi('playbooks', 'hq.playbooks.overrideType', 'Kinds of change',
    'Reword a step, shift its timing, reassign it, add a step or skip one.'),
  hi('playbooks', 'hq.playbooks.offset', 'Offset',
    'How many days before or after the moment this step happens.'),
  hi('playbooks', 'hq.playbooks.flow', 'Flow',
    'Who makes it and who posts it. This decides whose list the step lands on.'),
  hi('playbooks', 'hq.playbooks.asksNotes', 'Ask for notes',
    'Gives the client a notes box on this step, for when you need their input.'),
  hi('playbooks', 'hq.playbooks.retired', 'Retired steps',
    'Steps taken out of a playbook. Restore one at any time.'),
  hi('playbooks', 'hq.sync.future', 'Future campaigns only',
    'Keeps the change for new campaigns and leaves running ones as they are.'),
  hi('playbooks', 'hq.sync.undo', 'Undo last sync',
    'Puts back every row the last sync changed.'),

  /* HQ, Pipeline: info icons */
  hi('pipeline', 'hq.pipeline.ended', 'Ended',
    'Closed by default. Open it to see past clients.'),

  /* HQ, Reports: info icons */
  hi('reports', 'hq.reports.gaps', 'Not written yet',
    'Parts of the report that are still empty. Red ones block publishing. The rest only leave a gap.'),
  hi('reports', 'hq.reports.regenerate', 'Regenerate PDF',
    'Makes the PDF again after a change. It does not email anyone.'),
  hi('reports', 'hq.reports.numbers', 'Publish numbers',
    'For clients with no PDF report: puts the month\'s numbers in their portal.'),
  hi('reports', 'hq.reports.share', 'Share link',
    'A link to an audit for a prospect. It lasts 30 days and can be revoked.'),

  /* HQ, added after the words were written on 15 Dec 2026. */
  hi('calendar', 'hq.drawer.deleteMoment', 'Placeholder: Delete moment',
    ph('What deleting a moment removes and what it keeps.')),
  hi('client', 'hq.client.footage', 'Placeholder: Footage kept in',
    'Placeholder: where this client keeps their footage, as they answered at intake or on their Files tab.'),
  hi('vaultClient', 'hq.vault.rename', 'Placeholder: Rename a moment',
    'Placeholder: renames a moment that is named by its Drive folder. The client can do this too. Nothing in Drive is renamed.', { anchor: 'vault.rename' }),
  hi('today', 'hq.today.clientDeleted', 'Placeholder: Client deleted a moment',
    ph('What this notice means and what Got it does.')),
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
  // One attribute, one step for each audience: two of ours on one
  // element would leave the second with no "i" and no box.
  const taken = new Set<string>();
  for (const s of steps) {
    const key = `${s.audience}:${tourAnchor(s)}`;
    if (taken.has(key)) out.push(`Two ${s.audience} steps point at data-tour="${tourAnchor(s)}".`);
    taken.add(key);
  }
  const have = new Set(anchors);
  const named = new Set(steps.map(tourAnchor));
  for (const s of steps) {
    const at = tourAnchor(s);
    if (!have.has(at)) out.push(`Step ${s.id} (${s.page}) has no data-tour="${at}" anywhere: its feature was moved or removed.`);
  }
  for (const a of have) {
    if (!named.has(a)) out.push(`data-tour="${a}" has no step in the registry.`);
  }
  if (slots) {
    const places = new Set(slots);
    for (const s of steps) {
      const at = tourAnchor(s);
      if (s.info && !places.has(at)) out.push(`Step ${s.id} (${s.page}) has an "i" but no tourSlot('${at}') anywhere to put it.`);
    }
    for (const at of places) {
      if (!steps.some((s) => tourAnchor(s) === at && s.info)) out.push(`tourSlot('${at}') has no step in the registry that carries an "i".`);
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
