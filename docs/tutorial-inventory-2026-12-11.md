# Tutorial inventory: every tab and feature

A snapshot, written 11 Dec 2026 as Part 1 of the tutorial walkthrough, and not kept up to date.
The source of truth for the tutorial is the registry, `src/data/tutorial.ts`.
Client portal first, then HQ. Anchor ids are proposals; none exist in the code yet.
Paths are relative to the repo. The "selector" and "ref" columns are for the build, not for writing the text.

---

# Client portal: every tab and feature

I read everything and changed nothing. Paths below are relative to `/Users/masoncelum/BPMKTG-Website/`. `index.astro` means `src/pages/portal/index.astro`.

**How the page works.** One static shell has seven `<section class="pt-view" data-view="…">` views (index.astro:213-219). The router `route()` (index.astro:726) reads `location.hash` (`#/home`, `#/calendar`, `#/content[/<cardId>]`, `#/vault[/moment/<name>]`, `#/playbooks`, `#/reports[/<Platform>|/Shows]`, `#/files`). The view list is `VIEWS` (index.astro:691). An unknown hash goes to Home, and so does `#/vault` when the Vault is off. Every route change closes the drawer, the sheet and any tooltip, and scrolls to the top.

**How "who sees it" is decided.**
- Client type comes from `TYPE() = clientTypeById(DATA.client.type)` (index.astro:450). An unset type is an artist.
- Feature flags live in `src/data/client-types.ts:76-94`:

| Flag | Artist | Cheer gym |
|---|---|---|
| `musicGoals` | on | off |
| `tickets` | on | off |
| `streams` | on | off |
| `playbookAudit` | on | on |
| `monthCounter` | on | off |
| `deliveries` | off | on |
| `ownBuckets` | off | on |
| `reportPdf` | on | off |

- For a gym the server also strips data before it reaches the page (`trimForType`, client-types.ts:319-336): song/show goals, ticket link, tickets sold, capacity, streams, the Spotify/Apple Music/SoundCloud metrics, `Shows This Month`, `Tickets Sold`, and `reportPdf`. So some features disappear simply because the data is missing.
- Admin vs client comes from `VIEWER.role` (index.astro:535). "Admin" below means one of us looking at a client's portal.

**Selector collisions to watch when adding anchors.**
- `[data-tab]` is used by the phone tab bar (`data-tab="home"` etc.), by the Content My Content/Campaigns switch (`data-tab="own"|"campaigns"`, portal-content-view.ts:216) and by `.pt-conbody[data-tab]` (portal-content-view.ts:477). `route()` touches every `[data-tab]` (index.astro:734). Scope tab-bar anchors as `.pt-tabbar [data-tab="…"]`.
- `[data-view]` is used by the seven views and by the Vault view pills (`data-view="keepers"` etc., portal-vault.ts:417). The ids don't clash today.
- No `data-tour`, `data-anchor` or `data-tut` attributes exist anywhere yet.

---

## 1. Shell: top bar, account menu, side nav, phone tab bar, banners

**Drawn how.** The markup is static (index.astro:157-232). It is filled in by `mount()` (index.astro:522-567). The account menu is rebuilt every time it opens, by `openIdentityMenu()` (index.astro:602-667), so attributes must be set there. The install card comes from `installCard()` (src/scripts/portal-app.ts:187).

| Feature | What it does | Who sees it | Stable selector | Proposed anchor | Ref |
|---|---|---|---|---|---|
| Logo link | Goes to the public site `/` | all | `.pt-topbar-logo` | `shell.logo` | index.astro:159 |
| Tier badge | Shows the client's tier text | only when `client.tier` is set | `[data-tier]` | `shell.tier` | :163, :532-533 |
| Avatar / identity button | Initial, name and stage; opens the account menu (Esc closes, click outside closes) | all | `[data-identity]` (inside: `[data-avatar]`, `[data-topname]`, `[data-topstage]`) | `shell.account` | :168-176, :592-600 |
| Menu: Blueprint HQ | Link back to `/portal/hq` | admin only | `[data-menu-hq]` (script-set, `.pt-menu-item`) | `shell.account.hq` | :607-617 |
| Menu: Switch client list | One link per client portal; the current one is ticked | admin only, when `VIEWER.clients` is non-empty | `.pt-menu-label` + `.pt-menu-item` / `.pt-menu-on` | `shell.account.switch` | :618-630 |
| Menu: Notifications | Opens the Notifications sheet | clients only (hidden for admin) | `[data-notifications]` | `shell.account.notifications` | :634-646 |
| Menu: Log out | POSTs to logout, then goes to `/portal/login` | all | `.pt-menu-item` (no data attribute; the last item) | `shell.account.logout` | :648-654, :677-686 |
| Back-to-HQ band | "Back to HQ" link plus "You are looking at X's portal as Blueprint…" | admin only | `[data-asadmin]`, `[data-asadmin-back]`, `[data-asadmin-text]` | `shell.asadmin` | :182-194, :543-548 |
| Side nav (desktop) | Seven links (`#/home` … `#/files`), current one gets `aria-current` | all; hidden at ≤900px (portal.css:245-246) | `.pt-sidebar [data-nav="<id>"]` | `shell.nav.<id>` | :197-203 |
| Side nav Vault link | Link to the Vault | only when `vaultOn()`: admin, or `VIEWER.vault === true` (server sends that when `env.VAULT_DB` exists, functions/portal/[slug]/data.ts:85) | `[data-nav="vault"]` | `shell.nav.vault` | :199, :701, :711-713 |
| Side nav footer | "Something look wrong?" mailto link | all (desktop) | `.pt-nav-foot` | `shell.nav.help` | :205-208 |
| Phone tab bar | The same seven tabs at the bottom; the current tab's dot lights | phone/tablet ≤900px only | `.pt-tabbar [data-tab="<id>"]` (dot: `.pt-tab-dot`) | `shell.tabbar.<id>` | :223-231 |
| Tab bar Vault tab | Vault tab | same Vault condition as above | `.pt-tabbar [data-tab="vault"]` | `shell.tabbar.vault` | :225, :712 |
| Install card | "Put Blueprint on your home screen". On iPhone: three steps and a picture. Elsewhere: an Install button. Has a dismiss X (remembered in localStorage) | clients only; not when already installed or dismissed; non-iOS only after the browser fires `beforeinstallprompt` | `[data-app-card]` slot; card `[data-app-install="ios"|"prompt"]`; X `.pt-app-x` | `shell.install` | index.astro:212, :540-542; portal-app.ts:187-242 |
| "Updated, tap to refresh" bar | Reloads to the new version | when a new service worker is waiting | `[data-app-update]` | `shell.update` | portal-app.ts:51-63 (started in src/layouts/PortalLayout.astro:101-103) |
| Toast | Save results; "Undo" (5 s) on ticks and moves; error toast with Copy/Dismiss | all | `[data-toast]`, `.pt-toast-undo` | `shell.toast` | index.astro:264, :1895-1973 |
| Loading skeleton / failure page | Skeleton while loading; "This link isn't working" with a mailto | all | `[data-state="loading"]`, `[data-state="missing"]`, `[data-missing-mail]` | `shell.loading`, `shell.missing` | :119-154 |

**Notifications sheet** (opens in the shared sheet, built by `notificationSheet`, portal-app.ts:274-392):

| Feature | What it does | Who sees it | Selector | Anchor | Ref |
|---|---|---|---|---|---|
| Status line | "Checking…" / "Notifications are on…" / blocked / iPhone not installed / not set up | clients | `form.pt-app-notify .pt-sheet-note` | `notify.status` | :277, :354-389 |
| Turn on notifications | Asks the browser for permission and subscribes | when supported, not denied, not yet subscribed (on iPhone, only once installed) | `[data-push-on]` | `notify.turnon` | :320-352 |
| Per-kind checkboxes | Four kinds: "New content needs your review", "Your content moves forward (editing, scheduled, posted, delivered)", "Your monthly report is ready", "Photos and video from a moment are ready" (src/data/push.ts:27, :35-39) | when subscribed on this device | `.pt-app-kind input[data-kind="review"|"progress"|"report"|"media"]` | `notify.kinds` | :287-306 |
| Turn off on this device | Unsubscribes this device | when subscribed | `.pt-app-notify-body .pt-btn-sm` | `notify.off` | :307-317 |
| Close | Closes the sheet | all | `.pt-app-notify > .pt-btn` | `notify.close` | :279-282 |

---

## 2. Home (`#/home`)

**Drawn how.** Re-rendered by `renderHome(data)` (index.astro:767-896). It clears the root and redraws after every to-do, step or content change (index.astro:438, :1984, :2652). **Anchors must be set inside `renderHome` and its helpers.** No element in Home has a `data-*` hook today except step tick boxes and to-do rows.

| Feature | What it does | Who sees it | Selector | Anchor | Ref |
|---|---|---|---|---|---|
| Hero | Stage eyebrow, client name, tier line | all (eyebrow/tier only if set) | `[data-view="home"] .pt-hero` | `home.hero` | :774-777 |
| Term progress bar | "Month N of M" / "Starts in N days" / "Term complete", date range, animated bar | only when `termStart`/`termEnd` give a term | `.pt-term` | `home.term` | :779-801 |
| Announcement band | Message from Blueprint with a dismiss X (remembered per message in localStorage `pt-ann-<slug>`) | only when `client.announcement` is set and not dismissed | `.pt-announce` (X `.pt-announce-close`) | `home.announcement` | :805-823 |
| 90-day goals card | Goal quote and a countdown ("N days left", "days until you start", or "Final numbers") | only when `goals` or any numeric goal exists | `.pt-goals` | `home.goals` | :925-967 |
| Goal: Instagram followers | Current vs target, progress from the baseline, "+N since X", "need ~N/week" pace | only when `goalInstagramFollowers` is set (pre-snapshot text if no data yet) | `.pt-goals-grid > div` (no hook) | `home.goals.instagram` | :972-1006 |
| Goal: Songs past 10K streams | Count vs goal, per-release bars or "Out <date>" | only when `goalSongsAt10k` is set: artists only (`features.musicGoals`; nulled for a gym) | `.pt-song` rows | `home.goals.songs` | :1009-1068 |
| "+N more releases" button | Jumps to the Calendar showing only Moments (`cal.showAllMoments`) | artists, when there are more than 6 releases | `.pt-goal-more` | `home.goals.moreReleases` | :1057-1065 |
| Goal: Shows this month | Count vs goal and monthly average | only when `goalShowsPerMonth` is set (artists only) | (no hook) | `home.goals.shows` | :1071-1089 |
| Goal: Content that gets shared | TikTok shares over 28 days with a change pill | only when snapshots include `TikTok · Shares (28d)` | (no hook) | `home.goals.shares` | :1092-1109 |
| KPI strip | Up to four metric cards with change vs last snapshot or "Baseline"; each links to `#/reports/<Platform>` | when a snapshot exists. Metrics per type: artist = IG, TikTok, Spotify listeners, Email+SMS; gym = IG, TikTok, Facebook, YouTube (client-types.ts:157, :212) | `[data-view="home"] > .pt-grid-4 a.pt-kpi` | `home.kpis` | :829-838, :1132-1154 |
| "Your to-dos" card | Calendar steps the client owns plus content jobs in the next 14 days plus added to-dos; max 6 calendar rows | all | first `.pt-card` in `[data-view="home"] .pt-grid-2` | `home.todos` | :858-879, :1169-1233 |
| Weekly tally note | "N of M done this week" | only when there was something tickable this week | `.pt-card-note` | `home.todos.tally` | :868-875 |
| Add a to-do button | Opens the "Add a to-do" sheet | all | `.pt-todo-add` (in `.pt-todo-bar`) | `home.todos.add` | :1190-1194; portal-todos.ts:460-467 |
| Step tick box | Marks a client-owned step done or not done; "Ticked off" toast with Undo | rows where `canTick` (the client's own open steps) | `[data-step-box][data-step-id]` | `home.todos.tick` | :1294-1300, :2608-2632 |
| Added to-do row | Box, date chip or "Anytime", "To-do" tag, moment, note; opens edit (or read-only if Blueprint added it) | all | `.pt-row[data-todo-id]` | `home.todos.added` | portal-todos.ts:234-292 |
| Calendar/content row | Kind dot, date chip, tags (Tentative, To-do, flow chip), moment, meta; opens the detail drawer | all | `[data-view="home"] .pt-row` | `home.todos.row` | :1235-1331 |
| "Mark as posted" inline button | Opens the Mark as posted sheet | content rows the client posts, status Approved/Scheduled | `.pt-row-act` | `home.todos.markPosted` | :1314-1327 |
| "N more in the next two weeks" link | Goes to `#/calendar` | only when more than 6 to-dos | `.pt-card-more` | `home.todos.more` | :1223-1229 |
| To-dos empty state | "Nothing on you right now" | when empty | `.pt-empty` | `home.todos.empty` | :864-867 |
| "Coming up" card | Blueprint-owned items in the next 14 days (max 5) | all | second `.pt-card` in `.pt-grid-2` | `home.comingUp` | :884-894 |
| Coming-up empty state | "Nothing in the next two weeks" | when empty | `.pt-empty` | `home.comingUp.empty` | :889-893 |

**To-do sheets** (portal-todos.ts):

| Feature | What it does | Who sees it | Selector | Anchor | Ref |
|---|---|---|---|---|---|
| Add a to-do sheet | Fields: To-do text (counter shows when ≤40 characters left), Due date ("Anytime" if blank), Moment (only upcoming moments, shown only if any exist), Note; button "Add to-do" | all | `[data-sheet]` titled "Add a to-do" | `todo.add` | :296-378 |
| Edit to-do sheet | Same fields; Save; Delete needs a second tap ("Tap again to delete") | to-dos the viewer may edit (client-added, for a client) | `.pt-todo-del` | `todo.edit` | :380-429 |
| Read-only to-do sheet | Text, facts, "Blueprint added this one…", "Mark as done" / "Mark as not done" | to-dos Blueprint added, opened by the client | `.pt-todo-read` | `todo.read` | :431-458 |

---

## 3. Calendar (`#/calendar`, `#/calendar/<momentId>`)

**Drawn how.** Re-rendered by `drawCalendar()` (src/scripts/portal-calendar.ts:472-537). It clears the root on every redraw. The host config is in index.astro:1342-1411. **Anchors must be set in `calToolbar` (:539), `quickTabs` (:589), `layerChips` (:709), `layerHelp` (:739), the view functions and `unscheduledTray` (:1410), or in the host's `toolbarExtra`/`dayAction` (index.astro:1353-1387).** Preferences (layers, view, tray) are saved in localStorage `bp.portal.cal.v1`.

| Feature | What it does | Who sees it | Selector | Anchor | Ref |
|---|---|---|---|---|---|
| Prev / next arrows | Step by a month (or a week in Week view) | all | `.pt-toolbar .pt-navgroup .pt-btn-icon` | `calendar.nav` | cal :542-553 |
| Today button | Jumps to the current month | all | `.pt-toolbar > .pt-btn` (text "Today") | `calendar.today` | :555-557 |
| Month label | e.g. "March 2026" | all | `.pt-month-label` | `calendar.month` | :559 |
| View switcher | Month / Week / Agenda (phone defaults to Agenda; Week falls back to Agenda on a phone) | all | `.pt-seg[aria-label="Calendar view"]` | `calendar.views` | :564-580, :459-463 |
| Add a to-do | Opens the Add a to-do sheet | all | `[data-add-todo]` | `calendar.addTodo` | index.astro:1361-1365 |
| Add a moment | Opens the "Add a moment" apply-playbook sheet, on the new-moment form | all | `[data-add-event]` | `calendar.addMoment` | index.astro:1354-1358 |
| Quick views | Everything / Content only / My week (Week grid, Agenda on a phone) / Campaigns | all | `.pt-quick .pt-quick-tab` (on: `.pt-quick-on`) | `calendar.quickViews` | cal :363-407, :589-603 |
| Bucket multi-filter | "Every bucket" / "Bucket · N" checkbox list in Notion colours, with Clear | only when the content schema has buckets | `details.pt-multi` | `calendar.buckets` | :606-638 |
| Campaign filter | "Every campaign" dropdown of moments | only when there are campaigns | `select[aria-label="Filter by campaign"]` | `calendar.campaignFilter` | :640-662 |
| Status filter | Any status / Planned / In progress / Posted (content only) | all | `select[aria-label="Filter by status"]` | `calendar.statusFilter` | :664-677 |
| Unscheduled toggle | "Unscheduled · N" button shows or hides the tray | desktop (>900px), not in Agenda | `.pt-calrow .pt-btn[aria-pressed]` with folder icon | `calendar.trayToggle` | :679-692 |
| Campaign filter chip | Shows the active campaign with an X to clear | when a campaign filter is on (including from `#/calendar/<id>` or "See all steps") | `.pt-filter-chip` | `calendar.campaignChip` | :694-704 |
| Layer chips | Six toggles: Moments, Blueprint posts, You post, Film days, Your to-dos, Blueprint's work (PORTAL_LAYERS, src/data/portal.ts:967-980; labels cal :195-203 and index.astro:1351-1352) | all | `.pt-layers .pt-layer.pt-layer-<moments|postsOurs|postsTheirs|films|todos|blueprint>` | `calendar.layers` | :709-730 |
| "?" legend / help | "Reading the calendar": post, shoot, tentative, show, release, to-do, plus help text (including the drag-a-moment rule) | all. The release row is hidden for a gym (`legendRelease` is empty); the show row says "A competition or showcase" | `details.pt-help` | `calendar.legend` | :739-782 |
| Month grid | Days with up to 3 chips; today and selected highlighted | desktop | `.pt-cal-grid .pt-cal-cell` (`[data-cal-day]` drop targets) | `calendar.month.grid` | :1105-1165 |
| Phone month (dots) | Tap a date to list that day below | phone, Month view | `.pt-cal-date` buttons, `.pt-dots` | `calendar.month.dots` | :1132-1143 |
| Selected-day card | Day's rows, with "+" to add a to-do | phone, Month view | `.pt-card` after the grid | `calendar.dayList` | :1375-1397 |
| Day "+" | Adds a to-do due that day | desktop month cells, all week cells, phone selected-day header | `.hq-day-add[data-day-todo="YYYY-MM-DD"]` | `calendar.dayAdd` | index.astro:1377-1387; cal :1146, :1313, :1383 |
| "+N more" popover | Lists the overflow chips grouped by layer | desktop, day with more than 3 items | `.pt-chip-more`; `.pt-popover` (appended to body) | `calendar.more` | :1150-1158, :1518-1548 |
| Week grid | Seven columns of chips | Week view | `.pt-week` | `calendar.week` | :1291-1321 |
| Agenda | Day groups with rows and a "Today" tag; empty state "Nothing in <Month>" | Agenda view | `.pt-agenda-day` | `calendar.agenda` | :1323-1373 |
| Chips | Kinds: content post/film (bucket colour, done tick), step, moment, to-do; tentative is dashed; Blueprint work is muted; left edge shows the campaign | all | `.pt-chip.pt-chip-<post|film|show|release|moment|todo|…>`; `.pt-chip-tick-row` | `calendar.chip` | :1176-1289 |
| Chip tick box | Ticks a client step or to-do from the grid | tickable rows | `[data-step-box]` / `.pt-check` | `calendar.tick` | :1252-1266 |
| Drag to another day | Move a post date, own step or to-do (pointer events, ghost pill, drop-highlight). Dragging a moment opens a confirm sheet | desktop only; draggable rows marked `[data-drag="1"]`; locked rows `.pt-chip-locked` with tooltip ("Blueprint handles this one" / "We took this step out of the plan") | `[data-drag="1"]`, `.pt-ghost`, `.pt-cal-cell-drop` | `calendar.drag` | :933-1066, :1212-1217, :1262-1287 |
| Unscheduled tray | Ideas/Planned cards with no post date, grouped by bucket; search box "Title or shoot code"; drag onto a day to schedule; X to hide | desktop, not Agenda, when the tray is on | `aside.pt-tray`, `.pt-tray-search`, `.pt-traycard`, `.pt-tray-close` | `calendar.tray` | :1410-1511 |
| Empty / filtered state | "Nothing on the calendar yet" / "Nothing matches that" | when nothing is visible | `.pt-empty` | `calendar.empty` | :480-496 |
| Move-moment confirm sheet | "Move X?", date change, campaign-step count from the server, frozen note, progress bar; "Leave it" / "Move it"; Undo toast afterwards | after dragging or picking a moment date | `.pt-move-when`, `.pt-move-count`, `.pt-move-bar` | `calendar.moveMoment` | src/scripts/portal-move.ts:164-223 |

**Detail drawer for a calendar row** (step, moment or to-do). `openDrawer()` index.astro:1429-1607 fills the static `[data-drawer]`:

| Feature | What it does | Who sees it | Selector | Anchor | Ref |
|---|---|---|---|---|---|
| Tags | Kind (or the moment's own word, e.g. "Competition"), Tentative, flow chip | all | `[data-drawer-body] .pt-tag` | `drawer.tags` | :1448-1460 |
| "This one is ours" note | Explains the client can't move or tick it | Blueprint work the viewer can't date | `.pt-drawer-note` | `drawer.ours` | :1461-1464 |
| "Part of" box and "See all steps for this moment" | Shows the parent moment; the button filters the calendar to that campaign | rows with a moment | `.pt-partof`; button `.pt-btn` | `drawer.partOf` | :1466-1488 |
| Fact list | Date, Status, Channel, Venue, Playbook, Phase, Flow, Owner, Streams, Tickets/Capacity | when present (streams/tickets artists only) | `dl.pt-deflist` | `drawer.facts` | :1490-1512 |
| Your notes box | Auto-saving textarea ("Not saved yet" / "Saving" / "Saved") plus a "Save notes" button; read-only if the client can't write | steps with `asksNotes` or existing `clientNotes`; editable when `canWriteStepNote` (client-owned, client status) | `[data-step-note="<id>"]` | `drawer.notes` | :1516, :2743-2815 |
| Big tick box | "Mark as done" / "Done" | tickable steps | `[data-step-box].pt-check-big` | `drawer.tick` | :1518-1522 |
| Pending note | "This one needs us to shoot it / waiting on us…" | rows marked `pending` (added by the client's planning) | `.pt-drawer-note` | `drawer.pending` | :1531-1538 |
| Plan this with a playbook | Opens the apply flow for this moment | moment rows that have a date | `[data-plan-moment]` | `drawer.plan` | :1541-1550 |
| Move to another day / Move this and its steps | Opens the date-pick sheet (the phone and keyboard alternative to dragging) | rows the viewer may drag (moment or own step) | `.pt-btn` with cal icon (no hook) | `drawer.move` | :1552-1562, :2295-2330 |
| Brief | The step's brief text | when `brief` is set | `[data-brief]` | `drawer.brief` | :1564-1569 |
| Feeds | "Feeds" list of the pieces a film session is for | when `feeds` resolve to pieces | `.pt-feeds` | `drawer.feeds` | :1573-1576; src/scripts/portal-card-edit.ts:112 |
| Why it matters | Explanatory text | when set | `.pt-why` | `drawer.why` | :1578-1583 |
| Tickets & RSVP | Footer link to the ticket page | when `ticketLink` is set (artists only) | `[data-drawer-foot] .pt-btn-primary` | `drawer.tickets` | :1585-1597 |
| Close X / scrim / Esc | Closes the drawer; focus stays trapped inside while open | all | `[data-drawer-close]`, `[data-scrim]` | `drawer.close` | :239-241, :1609-1632 |

---

## 4. Content (`#/content`, `#/content/<cardId>` opens that card)

**Drawn how.** Re-rendered by `drawContent()` (index.astro:1873-1878), which calls `createContentView().draw` (src/scripts/portal-content-view.ts:456-490). It clears the root on every save, every filter change and every phone/desktop width change. The blocks above the switch, in order, are `conReview`, the counter and the deliveries tracker (index.astro:1866-1868). **Anchors must be set in each module's render function.**

| Feature | What it does | Who sees it | Selector | Anchor | Ref |
|---|---|---|---|---|---|
| Needs your review strip | Every card in Ready for Review, soonest first, with a count | only when at least one card is in Ready for Review | `section.pt-reviewstrip` | `content.review` | src/scripts/portal-content-review.ts:106-122 |
| Review card | Inline cut (slides viewer, preview box, or an "Open the edit" link, or "The cut is on its way"); title opens the drawer; media, campaign, "Posts <date>"; Caption; "Blueprint said" | same | `[data-review="<id>"]` (`.pt-rcard`) | `content.review.card` | review :41-104 |
| Approve / Request changes | Approve sets Approved. Request changes opens the feedback sheet (note required; pre-filled "Slide N:" for multi-slide posts) | same | `.pt-rcard-acts [data-act="approve"|"changes"]` | `content.review.approve`, `content.review.changes` | review :93-101; index.astro:2063-2070, :2408-2438 |
| Month counter | "Blueprint is making N pieces for you this month · N live", progress bar; prev/next month; click to expand the numbered list of pieces (each opens its card) | **artists only** (`features.monthCounter`) | `.pt-counts`, `.pt-count[data-group]`, `.pt-count-main`, `.pt-count-month`, `.pt-count-list` | `content.counter` | index.astro:1737-1749, :1867; src/scripts/portal-content-counter.ts:175-333 (client voice :219-225, :303-311) |
| Delivery tracker | "What we are finishing for you": tally, groups per competition (collapsible `<details>`, "N of M delivered"), each row has kind, title, due date, stage pill (To shoot / Shot / Editing-or-Grading / Delivered), and "Open" when there is a link | **cheer gym only** (`features.deliveries`) | `section.pt-deliv[data-deliveries]`, `details.pt-deliv-group[data-delivery-group]`, `li.pt-deliv-row[data-delivery][data-stage]`, `.pt-deliv-open` | `content.deliveries` | index.astro:1721-1732, :1868; src/scripts/portal-deliveries.ts:121-231 |
| My Content / Campaigns switch | Two-way toggle with live counts | all (portal always has `own`) | `.pt-seg.pt-sides button[data-tab="own"|"campaigns"]` | `content.sides` | portal-content-view.ts:203-223 |
| New idea floating button | Sticky "+ New idea" button; opens the quick-add sheet | all | `.pt-fab` | `content.newIdeaFab` | index.astro:1881-1889 |

**My Content side** (src/scripts/portal-own-content.ts, drawn by `draw()` :640-659; view remembered in localStorage `bp.portal.own.v1.<slug>`):

| Feature | What it does | Who sees it | Selector | Anchor | Ref |
|---|---|---|---|---|---|
| Ideas / Pipeline / Posted switch | Three views of the client's own board | all | `.pt-own-bar .pt-seg button[data-own="ideas"|"pipeline"|"posted"]` | `content.own.views` | :185-199 |
| Search | "Title or shoot code" | all | `.pt-own-bar .pt-input-search` | `content.own.search` | :201-212 |
| Bucket filter | "Every bucket" dropdown | all | `select[aria-label="Filter by bucket"]` | `content.own.bucket` | :227-229 |
| Source filter | "Any source" dropdown | only when there is more than one source | `select[aria-label="Filter by source"]` | `content.own.source` | :231-236 |
| New idea button | Opens quick-add in the current bucket | all | `.pt-btn-add` | `content.own.newIdea` | :238-245 |
| Ideas board | One column per bucket (plus "No bucket yet"); drag a card between columns to change its bucket; "+" in a column header adds an idea there | all; drag and "+" desktop only; phone shows pills to pick one bucket | `.pt-board-own .pt-board-col[data-bucket]`, `.pt-board-add`, phone `.pt-pillrow .pt-pill` | `content.own.ideas` | :400-501 |
| Pipeline board | Six columns: Planned, To film, Filmed, In edit, Ready to post, Posted (src/data/portal-content.ts:1056-1063). Drag between them; invalid columns dim; refusals explained in a toast | all; phone = list by stage with a "Move to" menu | `.pt-board-col[data-stage]`, `.pt-stagelist-sec[data-stage]`, `.pt-ccard-move` | `content.own.pipeline` | :516-597 |
| Horizontal scrollbar | Custom bar under wide boards | desktop | `.pt-hbar` | `content.own.hscroll` | src/scripts/portal-hscroll.ts |
| Posted archive | Newest-first list; each opens its card, with an external link to the live post | all | `.pt-posted .pt-posted-card`, `.pt-posted-link` | `content.own.posted` | :601-636 |
| Own card | Title, slide-stack badge, bucket chip, format tags, shoot code, next date, media, source, "You post", "Needs your review"; latest feedback; Approve / Request changes on cards in review (pipeline) | all | `article.pt-ccard` (open: `.pt-ccard-open`; actions: `.pt-ccard-act-approve`/`-changes`) | `content.own.card` | :262-396 |
| Empty states | "Your content board starts here", "Your idea well is empty", "Nothing is moving yet", "Nothing posted yet", "Nothing matches that" | when empty | `.pt-empty` | `content.own.empty` | :469-471, :565-568, :606-609, :648-651 |

**Campaigns side** (portal-content-view.ts):

| Feature | What it does | Who sees it | Selector | Anchor | Ref |
|---|---|---|---|---|---|
| Filter bar | Media; Waiting on (anyone / Blueprint / you); Posted by; Moment (if any); Month (if any); search "Search titles"; "Clear filters" | all; Clear only when filtering | `.pt-filters select[data-filter="media"|"waiting"|"postedBy"|"moment"|"month"]`, `.pt-filters .pt-input-search`, `.pt-filter-clear` | `content.campaigns.filters` | :225-303 |
| Campaign lanes | One collapsible lane per moment (type tag, date, "N of M posted" bar); plus "Other Blueprint pieces" lane | all | `section.pt-lane[data-lane]`, `.pt-lane-head` | `content.campaigns.lanes` | :330-370, :424-446 |
| Five-stage board | Plan / Make / Review / Ready / Posted columns (portal-content-data :588-594); drag between stages (blocked moves toast "Blueprint moves this one") | desktop; phone = stage list with a "Move to" menu | `.pt-board[data-board-scroll] .pt-board-col[data-stage]` | `content.campaigns.board` | src/scripts/portal-board.ts:309-389 |
| Campaign card | Title, slides badge, next-move line with a waiting dot, media, date, campaign, "Blueprint posts"/"You post", latest note | all | `article.pt-ccard[data-waiting]` | `content.card` | board :134-265 |
| Card Approve / Request changes | Same as the review strip | client role, card in Ready for Review | `.pt-ccard-act-approve`, `.pt-ccard-act-changes` | `content.card.review` | board :214-223 |
| "I filmed it" | Sets the card to Filmed | client role, Planned film job the client may move | `.pt-ccard-act-filmed` | `content.card.filmed` | board :228-236 |
| Phone "Move to" menu | Stage select on each card | phone (≤767px) | `.pt-ccard-move select` | `content.card.move` | board :283-305 |
| Empty states | "No campaign content yet" / "Nothing matches that" | when empty | `.pt-empty` | `content.campaigns.empty` | :436-441 |

**Content card drawer** (`openContentDrawer` index.astro:2097 → `fillContentDrawer` :2114 → shared `fillContentDrawer`, src/scripts/portal-content-drawer.ts:128-313; the body is rebuilt on every save):

| Feature | What it does | Who sees it | Selector | Anchor | Ref |
|---|---|---|---|---|---|
| Next move and tags | Next-move line; media, who posts, campaign, "Posts <date>" | all | `.pt-drawer-top`, `.pt-drawer-next[data-waiting]` | `card.next` | :136-167 |
| Ready for your review box | Approve / Request changes | client, card in Ready for Review | `.pt-review`, `.pt-review-actions` | `card.review` | :170-184 |
| Brief | Brief borrowed from the linked step | when the step has a brief | `[data-brief]` | `card.brief` | :187-193 |
| Slides viewer | Swipe frame, arrows, dots, "n / total", tap to play a video, "Open original" | carousel/story cards with slides | `.pt-slides[data-slides]`, `.pt-slides-prev`/`-next` | `card.slides` | src/scripts/portal-slides.ts:132-365 |
| Preview box | Cut played in place, or "Getting the preview ready…", plus "Open original" | cards with an `editLink` (not slides) | `.pt-preview`, `.pt-preview-open` | `card.preview` | src/scripts/portal-preview.ts |
| Open the edit in a new tab | Link to a non-Drive edit | client, non-Drive `editLink` | `.pt-btn-wide` | `card.openEdit` | :213-220 |
| Status select | Every status; a disallowed one toasts "Blueprint moves this one"; "Saved" tick | all | first `.pt-field` "Status" | `card.status` | :227-232; src/scripts/portal-fields.ts |
| Media | Select if the client owns the card (they post it), otherwise read-only | all | `.pt-field` "Media" | `card.media` | :235-240 |
| Caption / On-screen text | Text fields that save on blur | all | `.pt-field` "Caption", "On-screen text" | `card.caption` | :241-244 |
| Footage link / Post link | URL fields that save on blur | all | `.pt-field` "Footage link", "Post link" | `card.links` | :247-250 |
| Feedback thread | Notes by You or Blueprint with dates; "Add note" textarea | all | `ol.pt-thread`, `.pt-thread-add` | `card.feedback` | :84-126 |
| "More about this piece" | Title, Post date, Film by, Campaign (select, or read-only when linked to a step), Bucket (with "New bucket…" for gyms), Platforms, Format, Shoot code, Notes, Source | all; "New bucket…" only when `schema.ownBuckets` (gym, `features.ownBuckets`) | `details.pt-drawer-more` | `card.more` | :256-312 |
| Footer: Schedule | Opens the "Schedule this post" sheet | phone (≤900px), no post date, `canSchedule` | `[data-drawer-foot] .pt-btn` "Schedule" | `card.schedule` | index.astro:2148-2155, :2263-2285 |
| Footer: Add footage | Sheet with an "Open your Drive folder" link (if a Drive folder exists) and a required footage link; moves the card to Footage In | Filmed, or Planned with Film by, and no footage link | `.pt-drawer-actions` "Add footage" | `card.addFootage` | :2157-2165, :2363-2403 |
| Footer: Mark as posted | Sheet with an optional link; sets Posted (and today's date if none) | Approved/Scheduled cards the client posts | `.pt-drawer-actions .pt-btn-primary` | `card.markPosted` | :2167-2174, :2332-2359 |

**Quick-add "New idea" sheet** (index.astro:2183-2258): Idea title (required); Bucket select ("No bucket", plus "New bucket…" and a name box only when `schema.ownBuckets`, i.e. gyms); collapsible "Add dates" with Film by and Post date; "Add it" button. Anchor `content.newIdea`. Sheet selectors are `[data-sheet]`, `[data-sheet-title]`, `[data-sheet-body]`, `[data-sheet-close]` (index.astro:252-260; src/scripts/portal-sheet.ts).

---

## 5. Vault (`#/vault`, `#/vault/moment/<name>`)

**Drawn how.** Mounted once by `mountVault()` (src/scripts/portal-vault.ts:202), which is called lazily on first visit (index.astro:703-708) and kept. Its sub-areas (`.vt-head`, `.vt-notices`, `.vt-views`, `.vt-tools`, `.vt-filters`, `.vt-count`, `.vt-body`, `.vt-bar`) are static containers created at :231-241 and redrawn by `drawHead`/`drawViews`/`drawTools`/`drawFilters`/`drawBody`/`drawBar`. **The containers can take anchors once at mount (:231-241); anything inside them must be set in the draw functions.** The viewer and the Vault's own sheets are appended to `body` (:144, :1106).

**Shown only when `vaultOn()`:** admin, or `VIEWER.vault === true` (index.astro:701). A client is never given the admin parts (`admin = got.json.role === 'admin'`, vault :274).

| Feature | What it does | Who sees it | Selector | Anchor | Ref |
|---|---|---|---|---|---|
| Header | "Content Vault", "N files · synced X ago" | all | `.vt-head .vt-title` | `vault.head` | :329-346 |
| Sync now | Runs a Drive sync | admin only | `[data-sync]` | `vault.sync` | :347-353 |
| Sync notices | Progress, failure with Retry, folder-sharing problems | admin only | `[data-sync-line]`, `[data-sync-failed]` | `vault.notices` | :356-403 |
| View pills | Keepers, Unsorted, Never posted, Vertical video, Hero shots, Unreleased IDs, By moment, Finished, Everything (src/data/vault.ts:630-641), each with a count; Unsorted and Unreleased IDs only when non-empty; "Needs a moment" admin only | all (see notes) | `.vt-views .pt-pill[data-view="<id>"]` | `vault.views` | :405-426 |
| Search | "Search names, moments, tags, notes" | all | `.vt-search` | `vault.search` | :430-436 |
| Filters button | Shows or hides the filter row; shows the active count | all | `[data-filters]` | `vault.filtersToggle` | :437-439 |
| Filter row | Kind, Type, Orientation, Moment, Rating, Source, Tag (if any tags), Used, Unreleased, Held; "Clear filters" | all, when opened | `.vt-filters select.vt-filter` | `vault.filters` | :452-478 |
| Select / Done | Turns multi-select on; shift-click selects a range; numbered pick marks | all | `[data-select]` | `vault.select` | :440-448, :560-573 |
| Count line / Select all shown | "N files"; "Select all shown" while selecting | all | `.vt-count`, `.vt-linkbtn` | `vault.count` | :601-609 |
| Grid cell | Thumbnail, video duration, flags (Missing, Unreleased, rating, Held, Used); tap opens the viewer | all | `.vt-cell[data-id][data-type]`, `.vt-cell-open` | `vault.grid` | :510-537 |
| Star button | Star or unstar a file | all | `.vt-star` | `vault.star` | :526-532 |
| By-moment sections | Each moment: date, a strip of Photos / Vertical / Horizontal counts, up to 12 thumbnails, "See all N" | "By moment" view | `section.vt-show[data-show]`, `.vt-gaps[data-gaps]` | `vault.byMoment` | :641-709 |
| Announce delivery | Sends the client a "media is ready" push | admin only | `[data-announce]` | `vault.announce` | :663-669, :1051-1068 |
| Needs a moment list | Groups of files with a suggested moment; Confirm / No moment / "Confirm every suggestion" | admin only | `[data-needs]`, `.vt-need-input` | `vault.needsMoment` | :713-782 |
| Selection bar: Star, Tag, Use in a post | Batch actions on the selection | all, while selecting | `.vt-bar .vt-bar-acts .pt-btn` | `vault.bar` | :827-849 |
| Selection bar: Rate, Source, Moment, Hold for, More | Batch admin actions | admin only | same | `vault.bar.admin` | :840-846 |
| Tag sheet | Add a new tag, or tap existing tags to add or remove them | all | `.vt-sheet` "Tag N files", `.vt-tagset` | `vault.tagSheet` | :858-891 |
| Use in a post sheet | Creates a new Idea in the Content Pipeline with the picked files as slides (in pick order); name it; then "Open the Idea" / "Stay in the Vault" | all (not for files missing from Drive; capped at `MAX_USE_IDS`) | `.vt-sheet` "Use in a post", `.vt-use-strip` | `vault.use` | :997-1047 |
| Viewer | Full-screen overlay: close X, name, "i / N", prev/next (arrow keys too), image or video (with "Play preview" to convert a video) | all | `.vt-viewer[data-file]`, `.vt-viewer-x`, `.vt-viewer-nav`, `.vt-stage[data-state]`, `.vt-play` | `vault.viewer` | :1106-1340 |
| Viewer facts | Moment, Date, Type, Length, Size, Filed under; Rating/Source (read-only for a client); Unreleased; Held ("Put aside for a post…") | all | `.vt-facts` | `vault.viewer.facts` | :1346-1362 |
| Viewer actions | Open original, Star, Use in a post | all | `[data-original]`, `.vt-acts` | `vault.viewer.actions` | :1364-1377 |
| Viewer tags | Remove (×) or add with Enter | all | `.vt-tagset`, `.vt-tag-add` | `vault.viewer.tags` | :1380-1406 |
| Viewer notes | Textarea that saves on blur ("Note saved") | all | `.vt-field textarea` | `vault.viewer.notes` | :1409-1421 |
| Viewer admin block | Rating buttons, Source, Type, Moment, Hold for / Let go | admin only | `.vt-ours` | `vault.viewer.ours` | :1424-1479 |
| Used log | "Never posted" / where the file was used; admin can mark as used or "Made into a post…" | all (actions admin only) | `.vt-log` | `vault.viewer.used` | :1482-1513 |
| Empty / unavailable states | "Loading the Vault", "Nothing in the Vault yet", "Nothing here", "The Vault is not open" | when they apply | `.vt-body .pt-empty` | `vault.empty` | :243, :266-273, :594-619 |
| Deep link to a moment | `#/vault/moment/<name>` opens Keepers filtered to that moment (what the "media ready" notification opens) | all | n/a | `vault.momentLink` | :1518-1528 |

---

## 6. Playbooks (`#/playbooks`)

**Drawn how.** Re-rendered by `createClientPlaybooks().draw` (src/scripts/portal-playbooks.ts:1154-1248). It clears the root on every visit and after every request. Data is fetched on first open. Host config is at index.astro:1800-1808. **Anchors must be set in `draw`.**

| Feature | What it does | Who sees it | Selector | Anchor | Ref |
|---|---|---|---|---|---|
| Heading and intro | "Playbooks" plus the type's `playbooksIntro` line (same text for both types today) | all | `[data-view="playbooks"] .pt-toolbar h1`, `.pt-pb-intro` | `playbooks.intro` | :1157-1164 |
| Loading / failed / none | "Loading…", "The playbooks did not load…", "There are no playbooks to show yet." | when they apply | `.pt-pb-none` | `playbooks.empty` | :1166-1181 |
| Playbook Audit card | "The Playbook Audit: why your playbooks are built this way", type summary, "Written for you" tag if it is their own, View/Open and Download buttons | only when the server returns an audit: `features.playbookAudit` (both types). Artists fall back to the general audit (`audit.general: true`); gyms only see one if they have their own `playbookAuditUrl` (functions/portal/[slug]/playbooks/index.ts:42-45) | `section.pt-audit`, `.pt-audit-acts` | `playbooks.audit` | :1176-1177; src/scripts/portal-playbook-audit.ts:91-102, :29-47 |
| Playbook pills | One pill per playbook with its step count | all (with at least one playbook) | `.pt-pb-pills .pt-pill[data-playbook="<name>"]` | `playbooks.pills` | :77-95, :1184-1186 |
| Timeline | Phases, each with steps: offset label ("N days before"), title, why, "You"/"Blueprint" tag, "Changed for you" tag | all | `.pt-pb-timeline-client`, `.pt-pb-phase`, `li.pt-pb-step[data-who][data-changed]` | `playbooks.timeline` | :1189-1221 |
| Request a change | Opens a sheet with a required "What you would change" textarea and "Send the request" | steps with a `key` | `li.pt-pb-step .pt-pb-act` | `playbooks.request` | :1125-1152, :1209-1215 |
| Changes you have asked for | The client's requests with status (Waiting on Blueprint / Approved / Declined), playbook, date, step and reason | all (shows "None yet…" when empty) | `section.pt-pb-requests`, `li.pt-pb-ov[data-status]` | `playbooks.requests` | :1223-1247 |

**Apply-a-playbook / Add a moment sheet**, opened from Calendar "Add a moment" or the drawer's "Plan this with a playbook" (src/scripts/portal-apply.ts:82-546; host at index.astro:1779-1798). The sheet is marked `[data-apply-flow]` and set wide.

| Feature | What it does | Who sees it | Selector | Anchor | Ref |
|---|---|---|---|---|---|
| Which moment | Upcoming moments then past ones, plus "New moment…" | all | `[data-apply-moment]` | `apply.moment` | :119-121, :166-197 |
| New moment form | Moment name, Venue/city, Type (that client type's moment types), Date, last day, Notes; "Create the moment" | when "New moment…" is chosen | `[data-apply-new]`, `[data-apply-create]` | `apply.newMoment` | :123-145, :440-473 |
| Playbook checkboxes | "Plan it with a playbook", with a "Usual for a <type>" tag; pre-ticked from `playbooksFor` | when an existing moment is picked | `[data-apply-books]`, `.pt-apply-book` | `apply.books` | :148-150, :200-235 |
| Preview | Per playbook: each step's date, Yours/Blueprint, flow, priority, marks, "Waits for Blueprint to confirm", late-step note, overlap; "Already applied" facts | all | `[data-apply-preview]`, `.pt-apply-step[data-key]` | `apply.preview` | :153-155, :237-391 |
| Create button | "Create N steps…" / "Nothing to create" / "Working it out…" | all | `[data-sheet-body] button[type=submit]` | `apply.create` | :157, :475-509 |
| Done note | "Done: N steps created. Anything that is Blueprint's work is waiting for us to confirm it." | after creating | `[data-apply-after]` | `apply.done` | :511-516 |
| Close | Closes the sheet | all | button after submit | `apply.close` | :539-542 |

---

## 7. Reports (`#/reports`, `#/reports/<Platform>`, `#/reports/Shows`)

**Drawn how.** Re-rendered by `showPlatform(platform)` (index.astro:3001-3028). It clears the root on every route and every select change. It dispatches to `reportsOverview()` (:3316), `platformDetail()` (:4071) or `showsDetail()` (:3261). **Anchors must be set in these functions.**

| Feature | What it does | Who sees it | Selector | Anchor | Ref |
|---|---|---|---|---|---|
| No-reports empty state | "No reports yet" | when no published snapshots | `.pt-empty` | `reports.empty` | :3009-3024 |
| Snapshot picker | Picks which month or baseline to show | all (with snapshots) | `#pt-sel-snapshot` (`.pt-rep-head`) | `reports.snapshot` | :3323-3325, :4011-4027 |
| Compare to | "No comparison" or another snapshot (defaults to the previous month) | all; disabled with fewer than 2 snapshots | `#pt-sel-compare-to` | `reports.compare` | :3326-3335 |
| Documents shelf | "Documents · Yours to keep": rows for monthly reports and growth audits, with a "PDF" link or "PDF coming" | when any row has a PDF or there are at least 2 rows. Monthly-report rows are listed only if `features.reportPdf` (artist) or the snapshot has a PDF; audits for all | `section.pt-docs`, `li.pt-doc`, `.pt-doc-get`, `.pt-doc-pending` | `reports.documents` | :3480-3517 |
| From Mason | The month's written note | only when `snap.summary` has text | `section.pt-mason` | `reports.fromMason` | :3920-3937 |
| Headline row | "Last 28 days" or "Baseline · <date>": Total views, Net new followers, Spotify streams, Email + SMS list, each with a change pill | each card only if its data exists (Spotify gone for a gym) | `.pt-kpi.pt-headline` | `reports.headline` | :3947-4001 |
| Growth score gauge | "N / 40" ring with its data source | only when `growthScore` is set | `.pt-score-card` | `reports.growthScore` | :3367-3384 |
| Baseline note | "This is your baseline…" with the first report date | when there are fewer than 2 snapshots | `.pt-note` | `reports.baselineNote` | :3387-3397 |
| Shows section | Ticket headline, a bar per show, stats (average, best show, shows this term, sold out), "Detail" link; or a "ticket trend starts after <show>" empty state | only when a show has `ticketsSold` or a `Tickets Sold` snapshot exists, so artists only in practice (`features.tickets`) | `.pt-bars`, `.pt-ministats`, `a.pt-back[href="#/reports/Shows"]` | `reports.shows` | :3111-3161 |
| Platform groups | Headed by platform ("Audience you own" for Other) with a "Detail" link and a grid of metric cards (change pill or "Baseline", sparkline) | per platform present | `.pt-platform-head`, `a.pt-back[href^="#/reports/"]`, `.pt-kpi` | `reports.platforms` | :3404-3421, :4043-4069 |
| Info tooltip | "What X means" definition on hover, focus or tap | non-link metric cards that have a definition (mostly on platform detail) | `.pt-info`, `.pt-tip` (on body) | `reports.info` | :2967-2989 |
| Platform detail: back link | "All reports" | detail pages | `a.pt-back[href="#/reports"]` | `reports.back` | :4075-4079 |
| Platform detail: metric tabs | Pick which metric the line chart shows | detail | `.pt-tabs .pt-tab-btn[role=tab]` | `reports.detail.tabs` | :4104-4114 |
| Line chart | Hover crosshair and tooltip; one-snapshot note otherwise | detail | `.pt-chart-wrap`, `.pt-chart-tip` | `reports.detail.chart` | :4121-4132, :4234-4325 |
| Section groups | Sections with a one-line blurb each (SECTION_ORDER) | detail | `.pt-sect` | `reports.detail.sections` | :4137-4145 |
| Every metric table | Metric / Value / Change, with the data source | detail | `table.pt-table` | `reports.detail.table` | :4148-4182 |
| Shows detail page | Chart, stats, "Every show" list | `#/reports/Shows` (artists) | `[data-view="reports"] .pt-deflist` | `reports.showsDetail` | :3261-3314 |
| Admin publishing panel | Switched off (`PUBLISHING_IN_PORTAL = false`) | nobody | `.pt-admin` | n/a | :3874-3877 |

---

## 8. Files (`#/files`)

**Drawn how.** `renderFiles(c)` (index.astro:4352-4402). It is drawn once at mount and again only after an admin brief upload (:4538). **Anchors must be set in `renderFiles`, `briefCard` and `briefPanel`.**

| Feature | What it does | Who sees it | Selector | Anchor | Ref |
|---|---|---|---|---|---|
| Brand brief card | First card: "Brand brief", opens the PDF or link in a new tab; footer like "PDF · 1.1 MB · Updated Nov 6" or "Link · host" | only when a brief exists (`data.brief`, PDF or link) | first `a.pt-file` with the download/ext icon (no hook) | `files.brief` | :4383, :4412-4438 |
| Drive folder card | Opens the client's Drive folder | only when `client.driveFolder` is set | `a.pt-file` (text "Drive folder") | `files.drive` | :4358 |
| Content Vault card | When the Vault is on, goes to `#/vault` in the same window; otherwise opens the old Vault sheet link | Vault on, or `client.contentVault` set | `a.pt-file[href="#/vault"]` or external | `files.vault` | :4362-4364 |
| Roadmap card | Opens the roadmap | only when `client.roadmapLink` is set | `a.pt-file` (text "Roadmap") | `files.roadmap` | :4365 |
| Card "Open" footer | "Open" with an arrow (in-app) or external icon | each card | `.pt-file-open` | (part of each) | :4395-4397 |
| Empty state | "Nothing shared yet" | when no links and no brief | `.pt-empty` | `files.empty` | :4369-4380 |
| Brand brief admin panel | "Blueprint only": Upload / Replace PDF / "Upload a PDF instead" (25 MB limit) and a PDF/Open-link button | admin only | `section.pt-admin` (in Files), `.pt-brief-pick` | `files.briefAdmin` | :4449-4549 |

---

## Shared overlays (static shells)

- **Drawer:** `[data-drawer]`, `[data-drawer-title]`, `[data-drawer-body]`, `[data-drawer-foot]`, `[data-drawer-close]`, `[data-scrim]` (index.astro:235-245). Body filled by `openDrawer` (:1429) or `fillContentDrawer` (:2114).
- **Sheet:** `[data-sheet]`, `[data-sheet-scrim]`, `[data-sheet-title]`, `[data-sheet-close]`, `form[data-sheet-body]` (:251-260). Filled by `openSheet` (src/scripts/portal-sheet.ts:21). Every sheet reuses this one dialog, so a tutorial step can only tell sheets apart by `[data-sheet-title]` text or by markers inside the form: `[data-apply-flow]`, `.pt-app-notify`, `.pt-move-when`.
- **Vault sheets** are separate (`.vt-sheet`/`.vt-scrim`, portal-vault.ts:144-170). So are the calendar popover (`.pt-popover`) and the report tooltip (`.pt-tip`), both appended to `body`.

---

## Conditional features and their exact conditions

1. **Vault tab, Vault nav, Files→Vault in-app link:** `VIEWER.role === 'admin' || VIEWER.vault === true`. The server sends `vault: true` when `env.VAULT_DB` is bound (functions/portal/[slug]/data.ts:85; index.astro:701, :712, :719).
2. **Admin-only:**
   - Account menu "Blueprint HQ" and "Switch client" (index.astro:607-630).
   - Back-to-HQ band (:543-548).
   - Brand-brief upload panel (:4450).
   - All Vault controls marked admin above: Sync, notices, Needs a moment, Announce, Rate/Source/Moment/Hold/More, viewer `.vt-ours`, usage actions.
   - Admin also sees "Their notes" wording and is never shown the install card.
3. **Client-only (hidden for admin):**
   - Notifications menu item (:634).
   - Install card (portal-app.ts:188).
   - Review buttons on board cards (portal-board.ts:214).
   - "I filmed it" (portal-board.ts:228).
   - Drawer review box (portal-content-drawer.ts:170).
4. **`features.monthCounter`** (artist only): the Content month counter (index.astro:1867).
5. **`features.deliveries`** (cheer gym only): the delivery tracker (index.astro:1868).
6. **`features.ownBuckets`** (cheer gym only, via `schema.ownBuckets`): "New bucket…" in quick-add (index.astro:2209) and in the drawer's Bucket field (portal-content-drawer.ts:280).
7. **`features.reportPdf`** (artist only): monthly-report rows in Documents without a PDF ("PDF coming"). A gym only sees rows that actually have a PDF (index.astro:3485). The server also nulls `reportPdf` for a gym.
8. **`features.musicGoals`** (artist only): the Songs past 10K and Shows this month goal blocks, because a gym's `goalSongsAt10k`/`goalShowsPerMonth` are nulled (client-types.ts:323).
9. **`features.tickets`** (artist only): drawer Tickets & RSVP, Tickets sold/Capacity facts, and the Reports Shows section and detail page (data nulled for a gym, client-types.ts:326, :214).
10. **`features.streams`** (artist only): "Streams to date" in the drawer.
11. **`features.playbookAudit`** (both types): Playbook Audit card. Artists always (general fallback); gyms only with their own Playbook Audit URL.
12. **Per-type wording and data, no flag:**
    - Home KPI metrics (`homeMetrics`).
    - Calendar legend: the release row is hidden for a gym; the show row label differs.
    - Moment words ("Competition", "Showcase"…).
    - Apply-sheet moment types and example placeholders.
    - Pre-ticked playbooks (`playbooksFor`).
    - Hidden Spotify, Apple Music and SoundCloud metrics for a gym (Reports headline "Spotify streams" disappears).
13. **Data-driven (no flag):**
    - Tier badge (`client.tier`).
    - Term bar (term dates).
    - Announcement (`client.announcement`, not dismissed).
    - 90-day goals card (any goal set).
    - Shares goal (`TikTok · Shares (28d)` present).
    - Needs-your-review strip (any card in Ready for Review).
    - Documents shelf (any PDF, or at least 2 rows).
    - From Mason (`snap.summary`).
    - Growth score (`growthScore`).
    - Brand brief card ("only when a brand brief PDF or link exists").
    - Drive / Roadmap / old-Vault cards (their links set).
    - Bucket filter (schema has buckets).
    - Campaign filter (any campaigns).
    - Source filter in My Content (more than one source).
    - Unsorted and Unreleased IDs Vault pills (non-empty).
    - Step notes box (`asksNotes` or `clientNotes`).
    - Tick boxes (`canTick`: client-owned step in a client status, or an added to-do).
    - Add footage (Filmed, or Planned with Film by, and no footage link).
    - Mark as posted (Approved/Scheduled and `postedBy === 'Client'`).
14. **Screen-width-driven:**
    - Side nav vs bottom tab bar, and Month grid vs dots plus selected-day card, switch at 900px (portal.css:245; `isNarrow` src/scripts/portal-dom.ts:107).
    - The drawer's Schedule button appears at ≤900px.
    - Content boards switch to stage lists with "Move to" menus at ≤767px (`isPhone`, portal-board.ts:69).
    - Ideas board turns into bucket pills, drag-to-day is off, and the Unscheduled tray is hidden at ≤900px.

---

# Blueprint HQ: inventory of every tab and feature, for writing the tutorial

Nothing was changed. All paths are under `/Users/masoncelum/BPMKTG-Website/`.

**There is no `src/pages/portal/hq.astro` or `src/pages/portal/hq/`.** The whole HQ screen is one file, `src/pages/portal/hq-ui.astro` (4447 lines). The real address is `/portal/hq`, served by `functions/portal/hq/index.ts`, which checks the admin cookie and then returns this page (comment at hq-ui.astro:1-17). All data comes from `GET /portal/hq/data`.

---

## 0. The shell, routing and phone layout

### Routing
- **Hash routes.** `VIEWS = ['today','clients','calendar','content','vault','playbooks','pipeline','reports']` (hq-ui.astro:285).
- `currentView()` (398) reads the first segment of the hash. An unknown or empty hash goes to `today`.
- `route()` (403):
  - shows the matching `section.pt-view[data-view=X]` and hides the others;
  - sets `aria-current="page"` on every `[data-nav=X]`;
  - calls `draw(view)`.
- `draw(view)` (443) does `clear(root)` and calls the tab's draw function. The Vault is the one exception: it keeps itself (`drawVaultTab`, 423).
- Deep links:
  - `#/clients/<slug>` opens a client's page (`currentParam()` 462 → `drawClientDetail` 633).
  - `#/vault/<slug>[/…]` opens one client's Vault; the rest of the path goes to `VAULT_ONE.route(rest)` (440).
- The `hashchange` listener and the first `route()` are set up in `boot()` (4383; listener at 4442).
- `boot()` also does all of the following:
  - Loads saved preferences (`loadHqPrefs`, localStorage `bp.hq.v1`: Today's group-by and the calendar/content client filter).
  - Fetches the data.
  - Fills in the account email and the load timing.
  - Starts `syncPreviews()` and `syncVaultsOnOpen()` in the background.
  - Wires the Notifications button, search, the shared sheet, and the drawer's close and scrim.
  - Adds one document click handler that closes snooze menus and the search results.
- Screen states, all static markup:
  - `[data-state="loading"]` ("Loading HQ", 152)
  - `[data-state="locked"]` ("Not available", 158)
  - `[data-app]` (164), which holds the 8 empty `<section class="pt-view" data-view="…" hidden>` containers (165-172).

### Shell elements (static markup in hq-ui.astro)

| Element | Selector | Lines |
|---|---|---|
| Top bar | `header.pt-topbar.hq-top` | 118-133 |
| Logo (link to `#/today`) | `.hq-logo` | 119 |
| Search box | `[data-search]` wrapper, `input#hq-q[data-q]`, results `.hq-results[data-results]` | 123-128 |
| Notifications button | `button.hq-notify[data-notifications]` | 131 |
| Account (email) | `.hq-who[data-who]` | 132 |
| Side menu (desktop) | `nav.pt-sidebar[aria-label="Blueprint HQ"]`; items `a.pt-nav-item[data-nav=…]` | 136-149 |
| "Client portals" link | `a.pt-nav-item[href="/portal"]` (has no data-* attribute) | 144-147 |
| Load timing | `.hq-timing[data-timing]` | 148 |
| Phone bottom tab bar | `nav.pt-tabbar[data-many]`; items `a.pt-tab[data-nav=…]` | 180-188 |
| Drawer (shared by calendar rows and content cards) | `aside.pt-drawer[data-drawer]`, `[data-drawer-title]`, `[data-drawer-body]`, `[data-drawer-foot]`, `[data-drawer-close]`, scrim `[data-scrim]` | 195-205 |
| Sheet (dialogs) | `.pt-sheet[data-sheet]`, `[data-sheet-title]`, `form[data-sheet-body]`, `[data-sheet-close]`, `[data-sheet-scrim]` | 207-216 |
| Toast | `.pt-toast[data-toast]` | 218 |

The Undo toast is `hqUndoToast` (2114) and contains `button.pt-toast-undo`.

### Phone layout (CSS)

| Width | What changes | Where |
|---|---|---|
| ≤900px | `.pt-sidebar{display:none}`; `.pt-tabbar` becomes a fixed bottom grid; `.pt-main` gets bottom padding | `src/styles/portal.css:243-270` |
| ≤900px | `.pt-tabbar[data-many]` scrolls sideways, 58px minimum per tab (8 tabs) | `src/styles/vault.css:469-472` |
| ≤900px (`isNarrow()`) | Calendar month grid shows dots and opens a selected-day list; Agenda is the default view; there is no drag and no Unscheduled tray; week view is swapped for agenda | `src/scripts/portal-dom.ts:107`; CSS `portal.css:716-724` |
| ≤900px | Sheets become bottom sheets; the board's "New idea" button gives way to a floating button | `portal.css:1669+` |
| ≤767px (`isPhone()`) | Content board becomes a stage list, with a "Move to" select on each card | `src/scripts/portal-board.ts:69`; `portal.css:3955, 4048, 4347, 4423, 4463` |
| ≤720px | `.hq-top` wraps; the search moves to its own full-width row (`order:3`); stats go to 2 columns; client cards go to 1 column; report rows stack | `portal.css:3357-3371` |
| ≤560px | Drawer becomes a bottom sheet (88dvh) | `portal.css:786-793` |
| ≤560px | Sync banner stacks | `portal.css:4674` |
| ≤1100px | Playbooks split (timeline plus overrides) becomes one column | `portal.css:4103` |
| ≤620px | Base top-bar spacing tightens | `portal.css:199` |
| `hover:none` | The calendar day "+" is always visible | `portal.css:4644` |

### How each tab is drawn

Every tab is an empty `<section>` that is redrawn on each route.

| Tab | Draw function |
|---|---|
| Today | `drawToday` hq-ui.astro:3704 |
| Clients | `drawClients` 494, or `drawClientDetail` 633 |
| Calendar | `drawCalendarTab` 2207. It calls `hqCal()` (1320), a persistent `createCalendar` from `src/scripts/portal-calendar.ts:153`. First visit uses `render()`; later visits use `setRows/sync/draw`, so month, view and layers are kept. |
| Content | `drawContentTab` 2633 → `mountBoard` 2457 → `hqView(scope).draw` (`createContentView`, `src/scripts/portal-content-view.ts:120`) |
| Vault | `drawVaultTab` 423 → `mountVaultOverview` (`src/scripts/portal-vault.ts:1566`) or `mountVault` (`portal-vault.ts:202`). It persists while the hash still names it. |
| Playbooks | `hqPlaybooks().draw` 2726 → `createHqPlaybooks` (`src/scripts/portal-playbooks.ts:110`; draw at 935). Data loads on first open. |
| Pipeline | `drawPipeline` 2755 |
| Reports | `drawReports` 3196 |

---

## 1. Shell / global features

| Tab | Feature | What it does | When it shows | Stable selector | Proposed anchor |
|---|---|---|---|---|---|
| Shell | Side menu | Switches tab (8 views) | ≥901px | `nav.pt-sidebar`, `[data-nav]` | `hq.shell.nav` |
| Shell | Phone tab bar | The same 8 tabs, scrolling sideways | ≤900px | `nav.pt-tabbar[data-many]` | `hq.shell.tabbar` |
| Shell | Logo | Goes to Today | always | `.hq-logo` | `hq.shell.logo` |
| Shell | Global search | Searches client names, moment/step titles and content titles (2+ characters, up to 12 hits). Results link to the client portal (`/portal/<slug>`, `#calendar`, `#content`). Esc closes it. `searchAll` 4306, `wireSearch` 4342 | always | `[data-search]`, `[data-q]`, `[data-results]`, `.hq-result` | `hq.shell.search` |
| Shell | Notifications | Opens the "Notifications" sheet to turn push on or off on this device (`notificationSheet`, `src/scripts/portal-app.ts:~275`, url `/portal/hq/push`) | always | `[data-notifications]` | `hq.shell.notifications` |
| Shell | Account | Shows the signed-in admin's email | after load | `[data-who]` | `hq.shell.account` |
| Shell | Client portals | Link to `/portal` | sidebar only | `.pt-sidebar a[href="/portal"]` | `hq.shell.portals` |
| Shell | Load timing | Shows "Nms · server Nms · cached" | sidebar foot | `[data-timing]` | `hq.shell.timing` |
| Shell | Toast and Undo toast | Confirmations and errors; Undo after a calendar move | on action | `[data-toast]`, `.pt-toast-undo` | `hq.shell.toast` |

---

## 2. Today (`drawToday` hq-ui.astro:3704)

| Feature | What it does | When it shows | Selector | Anchor |
|---|---|---|---|---|
| Fortnight strip | Shows and releases across all clients in the next 14 days; each links to `/portal/<slug>#calendar` (`strip` 3976) | always; reads "No moment in the next fortnight." when empty | `.hq-strip`, `.hq-strip-item`, `.hq-strip-empty` | `hq.today.strip` |
| Client added: confirm | Moments and steps a client added from their portal that wait on us (`clientAdded` 3853) | only when rows have `pending` | `section.hq-added[data-client-added]`, rows `li[data-pending]` | `hq.today.client-added` |
| ↳ Got it | Acknowledges a client-added moment | the row is a Moment | button inside `li[data-pending]` | `hq.today.client-added.seen` |
| ↳ Confirm / Skip | Confirms a step onto our plan, or skips it. Confirm may prompt "how many teams" (1-24) | the row is a Step | `.hq-added-acts .pt-btn-primary` / second button | `hq.today.client-added.confirm` |
| Previews to fix | Drive files whose preview failed, plus setup problems (`fillPreviews` 3798; polls every 6s while files are still converting, `syncPreviews` 3769) | only when failures or setup lines exist | `[data-previews]`, `section[data-preview-failures]`, `li[data-preview-failed]` | `hq.today.previews` |
| ↳ Open in Drive / Try again | Opens the file, or retries the conversion | per failed row | `.hq-prev-acts a`, `.hq-prev-acts .pt-btn-primary` | `hq.today.previews.retry` |
| Deliverables-this-month band | One chip per client (counted in posts): "posted/total". Red when the month is off band; links to the client page (`owedBar` 3950) | live clients with a month counter | `.hq-owed`, `.hq-owed-item`, `.hq-owed-off` | `hq.today.owed` |
| Whose-work filter | Mine / Clients' / All (not saved) (`todayBar` 4000) | always | first `.hq-bar .hq-seg` (`aria-label="Whose work to show"`) | `hq.today.filter` |
| Group by | Date / Campaign (saved in `bp.hq.v1`) | always | second `.hq-seg` (`aria-label="Group by"`) | `hq.today.groupby` |
| Sections by date | Overdue (red) / Due today / This week (`section` 4040) | Group by Date | `section.hq-sec`, `.hq-sec-overdue` | `hq.today.sections` |
| Sections by campaign | One section per moment, with a campaign chip and a client link (`campSection` 3918) | Group by Campaign | `section.hq-sec` | `hq.today.campaigns` |
| Rows | A step, post or next action. Shows title, note, client chip (links to portal), owner, type, flow, campaign chip, and when it is due ("3 days late") (`rowNode` 4071) | always | `.hq-row[data-key]` | `hq.today.rows` |
| Tick box | Marks done. Step → Done, content → Posted, next action → clears its date (`doTick` 4234, `tickRequest` 4214) | only where `r.tickTo` | `.hq-tick` (`.hq-tick-none` otherwise) | `hq.today.tick` |
| Campaign chip | Opens that client's portal calendar filtered to the campaign | row has a moment and grouping is Date | `a.hq-camp` | `hq.today.campaign-chip` |
| Snooze | Clock button opens a menu: Tomorrow / Next week / Pick a date (no past dates) (`addSnooze` 4130, `doSnooze` 4254) | `r.snoozable` | `.hq-row-acts .pt-btn-icon`, `.hq-menu` | `hq.today.snooze` |
| Empty state | "Nothing outstanding" | no rows | `.pt-empty` | `hq.today.empty` |

---

## 3. Clients (`drawClients` 494 / `drawClientDetail` 633)

### List view (`#/clients`)

| Feature | What it does | When it shows | Selector | Anchor |
|---|---|---|---|---|
| Header and count | "Clients" with the number of Onboarding and Active clients | always | `.hq-bar`, `.hq-sec-count` | `hq.clients.header` |
| Client cards | Grid of cards; each links to `#/clients/<slug>` (`clientCard` 541) | stage is Onboarding or Active | `.hq-cards`, `a.hq-card` | `hq.clients.cards` |
| Health dot | Green/amber/red, with the reason on hover | per card | `.hq-health .hq-dot` | `hq.clients.health` |
| Onboarding tag | | stage is Onboarding | `.hq-tag` | `hq.clients.onboarding-tag` |
| Term bar | "Month N of M" and a progress bar | the client has a term | `.hq-term` | `hq.clients.term` |
| Next moment | Next show or release, "in N days", or "No moment booked" | always | `.hq-card-next` | `hq.clients.next-moment` |
| Stats | Ours overdue, theirs overdue, posted/due this week, deliverables (or "deliveries in" for delivery-type clients), last report | always | `.hq-stats .hq-stat` | `hq.clients.stats` |
| Rate step-up flag | "Rate step-up in N days" | step-up is soon | `.hq-card-flag` | `hq.clients.stepup` |
| Why line | First health reason | the health dot is not green | `.hq-card-why` | `hq.clients.why` |
| Empty state | "No live clients" | none | `.pt-empty` | `hq.clients.empty` |

### Client detail (`#/clients/<slug>`)

| Feature | What it does | When it shows | Selector | Anchor |
|---|---|---|---|---|
| Back link | Back to Clients | always | `a.hq-back` | `hq.client.back` |
| Name, health and "View as client" | Opens `/portal/<slug>` | always | `.hq-bar a.pt-btn-primary` | `hq.client.view-as` |
| Why band | All health reasons | when there are reasons | `.hq-why-band` | `hq.client.why` |
| Where they are | Stage, tier, monthly rate, term, overdue counts, posted this week, last report, plus the rate step-up "to $X" (`detailFacts` 696) | always | `section.pt-card.hq-block` (first) | `hq.client.facts` |
| Links | Client Folder, Content Vault (to `#/vault/<slug>`), Drive Folder, Brand Kit, Instagram, TikTok, Brand Brief (`linksCard` 751) | the links that exist | `.hq-links .hq-link` | `hq.client.links` |
| Brand brief control | Upload or Replace the PDF (25MB maximum, POST to `/portal/<slug>/admin/brief`); Paste a link (form with Save/Cancel); Remove (`briefControl` 790, `briefUpload` 858, `briefForm` 922) | always | `.hq-brief`, `.hq-brief-acts`, `.hq-brief-pick` | `hq.client.brief` |
| What we are waiting on | The client's open to-dos from steps (up to 12), with campaign chip and due date (`todosCard` 967) | always | 3rd `.hq-block` | `hq.client.waiting` |
| To-dos | Hand-added to-dos, shared with the client's home page. "Add a to-do" sheet (To-do, Due date, Moment, Note). A row tick, and an edit sheet with Save/Delete (`addedTodosCard` 1012 → `createTodos`, `src/scripts/portal-todos.ts:78`; add 363, edit 385, `addButton` 461) | always | `.pt-todo-bar .pt-todo-add`, `ul.hq-todos`, `[data-todo-id]` | `hq.client.todos` |
| Coming up | Next 14 calendar rows (`calendarCard` 1063) | always | `.hq-block` "Coming up" | `hq.client.coming-up` |
| Content (board for this client) | The same content view, scoped to the client. Has the **switch "Their own content" / Campaigns**, plus this client's counter or deliveries (`clientBoard` 2644) | always | `section.hq-sec > [data-boardroot]` | `hq.client.content` |
| Reports | Snapshots by month: draft, or published with a PDF link (`reportsCard` 1089) | always | `.hq-block` "Reports" | `hq.client.reports` |

Notes on fields in the request:
- **Next action and lead stage** are edited on the Pipeline tab, not here.
- **Rates** are shown read-only: monthly rate, plus the step-up and full rate.

---

## 4. Calendar (`drawCalendarTab` 2207; engine `src/scripts/portal-calendar.ts`)

| Feature | What it does | When it shows | Selector | Anchor |
|---|---|---|---|---|
| Client filter bar | All, or any set of clients, each with a colour dot. Saved in `bp.hq.v1`. Shared with Content (`whoBar` 2662, `afterWho` 2693) | always | `.pt-whobar`, `.pt-who`, `.pt-who-on` | `hq.calendar.clients` |
| Prev/Next and Today | Step by month or week (`calToolbar` portal-calendar.ts:539) | always | `.pt-navgroup .pt-btn-icon`, `.pt-toolbar > .pt-btn` "Today" | `hq.calendar.nav` |
| Month label | | always | `.pt-month-label` | `hq.calendar.month-label` |
| View switcher | Month / Week / Agenda (saved in `bp.hq.cal.v1`) | always | `.pt-seg[aria-label="Calendar view"]` | `hq.calendar.views` |
| Quick views | Everything / Content only / My week / Campaigns (`quickTabs` 589) | always | `.pt-quick`, `.pt-quick-tab` | `hq.calendar.quick` |
| Bucket multi-select | Narrows to chosen buckets, with a Clear button | when the schema has buckets | `details.pt-multi` | `hq.calendar.bucket` |
| Campaign filter | "Every campaign" select, plus a clearable chip | when campaigns exist | `select[aria-label="Filter by campaign"]`, `.pt-filter-chip` | `hq.calendar.campaign` |
| Status filter | Any / Planned / In progress / Posted | always | `select[aria-label="Filter by status"]` | `hq.calendar.status` |
| Unscheduled tray toggle | "Unscheduled · N" | desktop, not in Agenda | `.pt-calrow .pt-btn` with the folder icon | `hq.calendar.tray-toggle` |
| Layer chips | Moments, Blueprint posts, Client posts, No piece yet, Film days, Client to-dos, Blueprint tasks (`layerChips` 709; HQ labels at hq-ui.astro:1364) | always | `.pt-layers`, `.pt-layer-<key>` | `hq.calendar.layers` |
| "?" legend | Explains colours, dashed outlines, ↳ and dragging (`layerHelp` 739) | always | `details.pt-help` | `hq.calendar.help` |
| Month grid | Day cells with up to 3 chips (`monthView` 1105) | Month view | `.pt-cal-grid`, `.pt-cal-cell[data-cal-day]` | `hq.calendar.month` |
| Chips | Client dot, title, ↳ campaign. Click opens the drawer (`chip` 1176) | always | `.pt-chip`, `.pt-chip-who`, `.pt-chip-shared` | `hq.calendar.chips` |
| "+N more" | Popover listing everything on the day, grouped by layer (`openPopover` 1518) | day has more than 3 items | `.pt-chip-more`, `.pt-popover` | `hq.calendar.more` |
| Add a step "+" on a day | Opens the "Add step" sheet for that date (hq-ui.astro:1342) | every day cell (hover on desktop) | `.hq-day-add` | `hq.calendar.day-add` |
| Clash flag | A mark on a day where two clients are both busy (`dayClash`) | when there is a clash | `.pt-cal-flag` | `hq.calendar.clash` |
| Tick boxes | Mark a step done or not started (`calTickBox` 1431, `setCalStep` 1453) | steps the admin may tick | `.pt-check[data-step-box][data-step-id]` | `hq.calendar.tick` |
| Drag a step | Move it to another day (`attachDrag` 933 → `hqMover().moveStep`) | desktop, draggable steps | `[data-drag="1"]` | `hq.calendar.drag-step` |
| Drag a post | Reschedule a content card (`scheduleCard` 1068) | desktop | `.pt-chip-post[data-drag]` | `hq.calendar.drag-post` |
| Drag a moment | Moves the whole campaign; asks first in "Move X?" with Move it / Leave it (`src/scripts/portal-move.ts:165`) | desktop | `.pt-chip[data-drag]` on a moment | `hq.calendar.drag-moment` |
| Locked chip | Not-allowed cursor plus the reason | step cannot move | `.pt-chip-locked` | `hq.calendar.locked` |
| Week view | 7 columns with every chip (`weekView` 1291) | Week view | `.pt-week` | `hq.calendar.week` |
| Agenda | Days listed with client-first rows (`agendaView` 1323, `calItemRow` hq-ui.astro:1476) | Agenda, and the phone default | `.pt-agenda-day`, `.hq-calrow` | `hq.calendar.agenda` |
| Phone day list | List for the selected day, with a "+" in its head (`selectedDayList` 1375) | ≤900px, month view | `section.pt-card` after the grid | `hq.calendar.day-list` |
| Unscheduled tray | Cards with no post date, grouped by bucket, with search. Drag one onto a day (`unscheduledTray` 1410, `trayCard` 1483) | tray on, desktop, not Agenda | `aside.pt-tray`, `.pt-tray-search`, `.pt-traycard` | `hq.calendar.tray` |
| Empty state | "Nothing matches that" / "Nothing on the calendar yet" | no visible rows | `.pt-empty` | `hq.calendar.empty` |

### Calendar drawer for a step or moment (`openCalDrawer` hq-ui.astro:1581)

| Feature | What it does | When it shows | Selector | Anchor |
|---|---|---|---|---|
| Facts | Client, What, When, Status, Flow, Campaign, Where | always | `dl.hq-facts` | `hq.drawer.facts` |
| "Added by hand" tag | | hand-added step | `.hq-tag-hand` | `hq.drawer.hand-tag` |
| Title edit | Click, edit, Save/Cancel; Enter saves (`editableText`, `src/scripts/portal-card-edit.ts:38`; saved by `saveCalText` 1750 → PATCH `/portal/<slug>/card/<id>`) | always | `.pt-edit` (1st) | `hq.drawer.title` |
| Brief edit | "Brief (client sees this)" | always | `.pt-edit` (2nd) | `hq.drawer.brief` |
| Feeds | Lists the pieces a film session feeds. "Choose the pieces this feeds" / "Change pieces" opens a checklist sheet (`feedsBlock` card-edit.ts:112, `chooseFeeds` 2049) | step flow is the film session | `.pt-feeds` | `hq.drawer.feeds` |
| Client notes | What the client wrote (read-only) | the step asks for notes, or has some | `.pt-stepnote[data-step-note]` | `hq.drawer.client-notes` |
| Notes (internal) edit | Only Blueprint sees these | always | `.pt-edit` (last) | `hq.drawer.notes` |
| In the Vault | The moment's linked files: gaps strip, thumbnails, "Open in the Vault" (`momentVaultBlock` portal-vault.ts:1741) | the row is a moment | `.vt-moment[data-moment-vault]` | `hq.drawer.vault` |
| Add step | Opens "Add step" with the moment fixed | moment | `.pt-drawer-links .pt-btn-primary` | `hq.drawer.add-step` |
| Open in HQ / Their portal | Go to the client page, or their portal | always (when there is a client) | `.pt-drawer-links a.pt-btn` | `hq.drawer.links` |
| Delete step | Archive confirm; if the step has pipeline rows it asks "Delete both" or "Delete the step, keep the row" (`deleteHandStep` 1987) | hand-added step | `.hq-btn-del` | `hq.drawer.delete` |

### "Add step" sheet (`openAddStep` hq-ui.astro:1815)

- Fields: Moment (or fixed), Title, What kind (`HAND_KINDS`), Who does it (flow), Date, Brief, and Notes (internal).
- For the content kind there are also: Where, Default media, Pieces, Priority.
- A warning shows when the piece would take the month over the cap.
- Submit button: "Add step". It POSTs to `/portal/<slug>/step`.
- Proposed anchor: `hq.calendar.add-step`.

---

## 5. Content (`drawContentTab` 2633)

| Feature | What it does | When it shows | Selector | Anchor |
|---|---|---|---|---|
| Client filter bar | Same as Calendar (shared WHO set) | always | `.pt-whobar` | `hq.content.clients` |
| Header | "Content" plus the drag hint | always | `.pt-toolbar` | `hq.content.header` |
| Month counter | Per client: "N of 25 planned · N posted", band bar, month ←/→. Click the line to open the list of pieces (`createCounter`, `src/scripts/portal-content-counter.ts:65`; host hq-ui.astro:2333) | clients counted in posts | `.pt-counts`, `.pt-count[data-group]` (`data-state=under/over/ok`) | `hq.content.counter` |
| ↳ Month picker | | always (with the counter) | `.pt-count-month` | `hq.content.counter.month` |
| ↳ Add a piece | "Add a piece for <Month>" sheet (Title, What is it, Post date) | under target | `.pt-count-add` | `hq.content.counter.add` |
| ↳ "N over, trim or move" | Suggested-trims sheet: checkboxes, "Move to <date> instead", Apply; also "Film sessions no longer needed" (`openTrims`, `src/scripts/portal-pieces.ts:234`) | over the cap | `[data-trim]` | `hq.content.counter.trim` |
| ↳ Undo last trim | | after a trim | `[data-undo-trim]` | `hq.content.counter.undo` |
| ↳ Create missing pieces | Month-checkbox sheet, then Create (`openMissingPieces` pieces.ts:52) | always (admin) | `[data-create-missing]` | `hq.content.counter.missing` |
| ↳ Media chips | Filter the board to that media and month | the month has pieces | `.pt-count-chips .pt-count-chip` | `hq.content.counter.media` |
| ↳ Piece list | Each row opens the card; shows an "over cap" tag | counter opened | `ol.pt-count-list` | `hq.content.counter.list` |
| Deliveries | Per client: Add a delivery (kind, moment, name, due), stage select, Add/Change link, Remove, Open (`createDeliveries`, `src/scripts/portal-deliveries.ts`; host hq-ui.astro:2375; row 120) | clients counted in deliveries | `[data-deliveries]`, `li[data-delivery]`, `details[data-delivery-group]` | `hq.content.deliveries` |
| Filters | Any media, Waiting on…, Posted by…, Any moment, Any month, search titles, Clear filters (`filterBar` content-view.ts:225) | Campaigns side | `.pt-filters`, `select[data-filter=media\|waiting\|postedBy\|moment\|month]`, `.pt-input-search`, `.pt-filter-clear` | `hq.content.filters` |
| "Client's own content" toggle | Adds each client's own posts as one more lane | roster view only | `input[data-own-toggle]` | `hq.content.own-toggle` |
| Campaign lanes | One per moment: client · title, type, date, "N of M posted" bar. Collapse or expand (`laneEl` 330) | always | `section.pt-lane[data-lane]`, `.pt-lane-head` | `hq.content.lanes` |
| Board columns | Plan / Make / Review / Ready / Posted, with counts | desktop | `.pt-board[data-board-scroll]`, `.pt-board-col[data-stage]` | `hq.content.board` |
| Cards | Title, slide badge, client, next move, media, date, campaign, who posts, latest note. Click opens the drawer (`cardEl` board.ts:134) | always | `article.pt-ccard` (`data-waiting`) | `hq.content.cards` |
| Drag between stages | HTML5 drag, with blocked columns dimmed; saves status (`column` board.ts:309 → `saveCalCard`) | desktop | `.pt-ccard[draggable]`, `.pt-board-list` | `hq.content.drag` |
| Phone "Move to" | Stage select on each card | ≤767px | `.pt-ccard-move select` | `hq.content.move-menu` |
| Empty states | "No campaign content yet" / "Nothing matches that" | | `.pt-empty` | `hq.content.empty` |

### Content card drawer (`openCardDrawer` 2524 → `fillContentDrawer`, `src/scripts/portal-content-drawer.ts:128`)

| Feature | What it does | When it shows | Selector | Anchor |
|---|---|---|---|---|
| Next move and tags | Client, next move, media, who posts, campaign, "Posts <date>" | always | `.pt-drawer-top` | `hq.card.top` |
| Brief | The brief from the step the card delivers | when there is a brief | `.pt-brief[data-brief]` | `hq.card.brief` |
| Slides / preview | Slides of a multi-file post, or a preview frame | when present | `.pt-slides` / preview | `hq.card.preview` |
| Edit link | Paste the link to the cut | admin | url field "Edit link" | `hq.card.edit-link` |
| Status | Select from every status | always | Status select | `hq.card.status` |
| Media, Caption, On-screen text | Editable fields | always | text and select fields | `hq.card.fields` |
| Footage link, Post link | Editable links | always | url fields | `hq.card.links` |
| Notes thread | Notes list; "Add note" | always | `ol.pt-thread`, `.pt-thread-add` | `hq.card.thread` |
| "More about this piece" | Title, Post date, Film by, Campaign, Bucket (with "New bucket…"), Platforms, Format, Shoot code, Notes, Source | always (closed by default) | `details.pt-drawer-more` | `hq.card.more` |
| Footer | Open in HQ / Their portal; "Added by hand" tag and Delete step | Delete step only when the card's step was hand-added | `.pt-drawer-links`, `.hq-btn-del` | `hq.card.foot` |

### Client page Content: "Their own content" side
Built by `createOwnContent` (`src/scripts/portal-own-content.ts`; host hq-ui.astro:2434).

- Ideas / Pipeline / Posted switch: `.pt-own-bar .pt-seg button[data-own]`.
- "Title or shoot code" search.
- Bucket filter, and a Source filter.
- "New idea" button (`.pt-btn-add`) and a per-bucket "+" (`.pt-board-add`). Both open the "New idea" sheet (`hqNewIdea` 2478).
- Pipeline stages: Planned, To film, Filmed, In edit, Ready to post, Posted.
- Proposed anchor: `hq.client.own-content`.

---

## 6. Vault (`drawVaultTab` 423)

| Feature | What it does | When it shows | Selector | Anchor |
|---|---|---|---|---|
| Overview | "Content Vault: every photo and clip each client owns". One card per client (`mountVaultOverview` portal-vault.ts:1566) | `#/vault` | `[data-client]` cards, `[data-list-note]` | `hq.vault.overview` |
| ↳ Client card | Sync state line; stats (files, keepers, unsorted, need a moment, missing); "not shared" warning | per client | `.vt-client-stats`, `.vt-client-line[data-state]` | `hq.vault.client-card` |
| ↳ Open / Sync now / Retry | Opens that client's Vault, or runs a sync | per client | `[data-sync-now]` | `hq.vault.sync-now` |
| One client: header | "All clients" back button, "<Name>: Content Vault", file count, synced ago, "Sync now" (`drawHead` 329) | `#/vault/<slug>` | `.vt-back`, `[data-sync]` | `hq.vault.head` |
| Sync notices | Progress line; failed with Retry; thumbnails left; per-folder warnings (not shared: copy the service email; not found; not set) with "Open folder" (`drawNotices` 356) | admin | `[data-sync-line]`, `[data-sync-failed]`, `.vt-note-warn` | `hq.vault.notices` |
| View pills | Keepers, Unsorted, Never posted, Vertical video, Hero shots, Unreleased IDs, By moment, Finished, Needs a moment, Everything (`drawViews` 405; list at `src/data/vault.ts:630`) | some pills only when non-empty | `.pt-pill[data-view=<id>]` (note: the same attribute name as the view sections) | `hq.vault.views` |
| Search | "Search names, moments, tags, notes" | always | `.vt-search` | `hq.vault.search` |
| Filters | Kind, Type, Orientation, Moment, Rating, Source, Tag, Used, Unreleased, Held, and Clear filters (`drawFilters` 452) | Filters toggled on | `[data-filters]`, `.vt-filter` | `hq.vault.filters` |
| Select mode | Select or Done; tap to pick; Shift for a range; "Select all shown" | always | `[data-select]`, `.vt-picking`, `.vt-pick` | `hq.vault.select` |
| Grid | Thumbnails with duration and flags (Missing, Unreleased, rating, Held, Used); ☆ star; infinite scroll (`cellOf` 510) | always | `.vt-grid`, `.vt-cell[data-id][data-type]`, `.vt-star` | `hq.vault.grid` |
| By moment | Per-moment header with date, "Announce delivery" / "Announce again", gaps strip (Photos, Vertical, Horizontal), "See all N" (`drawByShow` 675, `confirmAnnounce` 1051) | By moment view | `section.vt-show[data-show]`, `[data-announce]`, `.vt-gaps[data-gaps]` | `hq.vault.by-moment` |
| Needs a moment | File groups with a suggestion input, Confirm, No moment, and "Confirm every suggestion" (`drawNeedsShow` 713) | Needs a moment view | `.vt-needs[data-needs]`, `.vt-need` | `hq.vault.needs-moment` |
| Selection bar | Star, Tag, Rate, Source, Moment, Hold for, More…, "Use in a post" (`drawBar` 827). Sheets: tag 858, moment 893, more 915, hold 981, made-from 988, use 997 | selecting with at least 1 picked | `.vt-bar-acts` | `hq.vault.bar` |
| Viewer | Large view with ←/→ keys and Esc. Side panel: star, "Use in a post", tags, notes, rating, source/type, Moment (Confirm/Save), Hold for / Let go (`openViewer` 1106) | file clicked | `[data-file]`, `.vt-tag-x` | `hq.vault.viewer` |

---

## 7. Playbooks (`createHqPlaybooks`, `src/scripts/portal-playbooks.ts:110`; draw 935)

| Feature | What it does | When it shows | Selector | Anchor |
|---|---|---|---|---|
| Header | "Playbooks" and a one-line intro | always | `.pt-toolbar` | `hq.playbooks.header` |
| Sync Review banner | "Changes not yet in active campaigns" / "Catch-up review" / "A sync did not finish", with a Review button (`syncBanner`, `src/scripts/portal-playbook-sync.ts:67`) | only when something is pending | `[data-sync-banner]`, `[data-sync-review]` | `hq.playbooks.sync-banner` |
| Review sheet | Details below (`openSyncReview` sync.ts:103) | opened from the banner or "Review campaigns" | wide `[data-sheet]` | `hq.playbooks.review` |
| Playbook Audit panel | The general audit: View / Download / Upload or Replace PDF. "Custom audits" list per client: View / Upload or Replace / Remove (`hqAuditPanel`, `src/scripts/portal-playbook-audit.ts:164`) | the client type has the audit feature (artist) | `[data-playbook-audit]`, `[data-audit-roster]`, `[data-audit-upload]`, `[data-audit-view]`, `[data-audit-download]`, `li[data-client]` | `hq.playbooks.audit` |
| Client-type tabs | "<Type> playbooks" (for example Artist, Cheer Gym) (`kindBar` 191) | always | `.pt-pb-kind[data-pb-kind]`, `.pt-tab-btn[data-kind]` | `hq.playbooks.types` |
| Apply a playbook to a moment | Opens the apply flow (`openApplyFlow`, `src/scripts/portal-apply.ts:82`) | always | `[data-apply-open]` | `hq.playbooks.apply` |
| New playbook | Sheet: name, moment kind, first phase, first step, offset, flow; "Start the playbook" (`newPlaybookSheet` 233) | always | `[data-new-playbook]` | `hq.playbooks.new` |
| Empty type | "No <Type> playbooks yet" | the type has none | `[data-pb-empty]` | `hq.playbooks.empty` |
| Showing selector | "The master, as it is" or "As <Client> gets it", plus an "N requests waiting" tag | always | `select[data-pb-client]` | `hq.playbooks.showing` |
| Playbook pills | Pick a playbook, with step counts (`playbookPills` 77) | always | `.pt-pb-pills .pt-pill[data-playbook]` | `hq.playbooks.pills` |
| Timeline | Phases, then steps: offset, title, brief, "Asks the client for notes", notes, tags (flow, type, priority, media/pieces, Skipped/Added for client). Changed values show the master value on hover (`timeline` 906, `stepRow` 834) | always | `.pt-pb-timeline`, `li.pt-pb-step[data-step]` (`data-skipped/added/changed`) | `hq.playbooks.timeline` |
| Edit a step | Inline form: Title, Offset, Flow (shows the owner), Phase (or a new one), Priority/Default media/Pieces (deliverable flows), Brief, "Ask the client for notes", Notes. Save, Cancel, "Archive this step". Every save goes through the "Change this step?" confirm sheet (`stepForm` 306, `confirmMaster` 168) | master view | `.pt-pb-act` "Edit", `form.pt-pb-edit` | `hq.playbooks.edit-step` |
| Add a step | "Add a step to <playbook>", then the form, then "Add it for everyone" | master view | `.pt-pb-addstep` | `hq.playbooks.add-step` |
| Override (per step) | Opens the override sheet seeded with that step | a client is selected | `.pt-pb-act` "Override" | `hq.playbooks.override-step` |
| Overrides panel | "<Client>'s overrides": Review campaigns, "Apply <playbook> to a moment", "+ Override". Groups: Inbox / Approved / Not applied (`overridesPanel` 787) | a client is selected | `.pt-pb-panel`, `[data-update-campaigns]`, `.pt-pb-group[data-group=requested\|approved\|off]` | `hq.playbooks.overrides` |
| Override row | Status, type, playbook, "Asked by the client", what changes, reason. Buttons: Apply to open steps in upcoming moments / Edit / Switch off (approved); Approve / Edit / Finish it / Set the change / Decline / Delete (otherwise) (`overrideRow` 734) | per override | `li.pt-pb-ov[data-override][data-status]`, `.pt-pb-ov-acts` | `hq.playbooks.override-row` |
| Override sheet | Change type (Reword / Shift timing / Reassign / Add step / …), Step, New wording, New offset, New flow, Reason. Save as draft / Approve now (`overrideSheet` 520) | | wide sheet | `hq.playbooks.override-sheet` |
| Apply to running campaigns | Dry-run list, then "Apply to N steps" (`applyToOpen` 673) | approved override | sheet | `hq.playbooks.apply-open` |
| Retired / menu | Closed by default; "Restore to <playbook>" per step (`retiredSection` 1021) | master view, when retired steps exist | `details.pt-pb-retired[data-retired]` | `hq.playbooks.retired` |

### Review sheet contents (sync.ts)
- "Showing" client select: `[data-sync-client]`.
- "Earlier updates and their undo": `[data-sync-old]`. It opens `openPlaybookUpdate` (`src/scripts/portal-playbook-update.ts:66`), which has checkboxes "Scheduled by hand: no date changes" (`[data-no-dates]`) and "Move hand-set dates too" (`[data-redate]`), "Write N changes", and "Undo last update" (`[data-undo-update]`).
- Last-sync line with Resume / Undo last sync / Every row it changed: `[data-sync-resume]`, `[data-sync-undo]`, `[data-sync-log]`.
- Summary: `[data-sync-sum]`.
- Months table (before → after, flags anything over 25).
- Collapsible groups by moment or field, each with an "All" tickbox and per-row checkboxes: `[data-sync-group]`, `li[data-sync-row]`.
- "Not touched" details.
- Buttons: Close / "Future campaigns only" or "Dismiss the catch-up" (`[data-sync-future]`) / "Apply N changes to active campaigns".
- Progress bar while it runs: `[data-sync-progress]`.

### Apply flow (portal-apply.ts:82; title "Apply a playbook to a moment")
- Client select.
- Moment select, or "New moment…" with Moment name, Venue/city, Type, Date, Last day, Notes, and "Create the moment" (`[data-apply-create]`).
- Playbook checkboxes, tagged "Usual for a show": `[data-apply-books]`.
- Preview of steps: `[data-apply-preview]`. Includes the late-step "Tick to keep it" checkbox (`[data-keep]`), "One per team. How many?" (`[data-pieces]`), and the owed pieces list (`[data-apply-owed]`).
- Submit "Create N steps and M pieces".
- After: "Undo this apply" (`[data-apply-undo]`) and Close.
- Proposed anchor: `hq.playbooks.apply-flow`.

---

## 8. Pipeline (`drawPipeline` 2755)

| Feature | What it does | When it shows | Selector | Anchor |
|---|---|---|---|---|
| Totals | Active MRR, in proposals, "active N of 3" (orange when full) | always | `.hq-totals .hq-total` | `hq.pipeline.totals` |
| New lead | Opens the inline form at the top of the Lead column: Artist, Lead source (Referral, Outreach, Inbound, Show Media Client, Network), Next action, Date; "Add lead" / Cancel. POSTs to `/portal/hq/client` (`newLeadForm` 2974) | always | `.hq-bar .pt-btn-primary`, `form.hq-form-new` | `hq.pipeline.new-lead` |
| Stage columns | Lead, Call Booked, Proposal Sent, Onboarding, Active, Paused, Ended, each with a count. Sorted by next-action date (`pipeColumn` 2800) | always | `.hq-pipe`, `.hq-pipe-col[data-stage]`, `.hq-pipe-body[data-drop]` | `hq.pipeline.columns` |
| Ended collapse | Expand or collapse the Ended column | Ended column | `.hq-pipe-toggle` | `hq.pipeline.ended-toggle` |
| Lead card | Name, monthly rate, tier · source, next action and date (red when late) or "No next action" (`pipeCard` 2844) | per client | `.hq-pipe-card[data-id][data-stage]` | `hq.pipeline.card` |
| Edit | Inline form: Next action, Date, Stage select; Save/Cancel. PATCHes `/portal/hq/client/<id>` (`editForm` 2909) | always | `.hq-pipe-foot .hq-pipe-link` "Edit", `.hq-pipe-card.is-editing form.hq-form` | `hq.pipeline.edit` |
| Open | Goes to `#/clients/<slug>` | the client has a slug | `.hq-pipe-foot a.hq-pipe-link` | `hq.pipeline.open` |
| Drag to stage | Pointer drag (works on touch). Optimistic, rolls back on failure (`makeDraggable` 3084) | always | `.hq-pipe-card`, `.hq-ghost`, `.is-over` | `hq.pipeline.drag` |
| Empty column | "Nothing here" | the column is empty | `.hq-pipe-empty` | `hq.pipeline.empty` |

---

## 9. Reports (`drawReports` 3196)

| Feature | What it does | When it shows | Selector | Anchor |
|---|---|---|---|---|
| Drafts | Unpublished monthly snapshots: client · month, Draft pill, Win/Watch quotes, "Not written" gap chips (red when blocking) (`draftRow` 3259, `gapLine` 3349) | always (with an empty note) | 1st `section.hq-sec`, `.hq-doc`, `.hq-doc-gaps .hq-gap` | `hq.reports.drafts` |
| ↳ Preview | Opens `<base>/preview` in a new tab | client has a slug | `.hq-doc-acts a` "Preview" | `hq.reports.preview` |
| ↳ Regenerate PDF | POST `<base>/pdf` | PDF-type client | `.hq-doc-acts button` | `hq.reports.regenerate` |
| ↳ Publish | Renders, publishes and emails; the toast reports the email result | PDF-type client | `.hq-doc-acts button` "Publish" | `hq.reports.publish` |
| ↳ Publish numbers | Numbers-only publish | client type without a PDF | button "Publish numbers" | `hq.reports.publish-numbers` |
| ↳ PDF link | | `reportPdf` exists | `.hq-doc-acts a` "PDF" | `hq.reports.pdf` |
| ↳ No slug note | "No portal slug on the client row." | no slug | `.hq-doc-cant` | `hq.reports.no-slug` |
| Published | Latest 24 published months; published date, emailed / no email on record; Preview, Regenerate, PDF (`publishedRow` 3363) | always | 2nd `section.hq-sec` | `hq.reports.published` |
| Growth audits | Audience, status, date, data window; pill (In their portal / Not shown / Link live / No link); short-version quote; Preview, Generate PDF (lists missing headings) (`auditRow` 3404) | always | 3rd `section.hq-sec` | `hq.reports.audits` |
| ↳ Share links | Create or New share link (30 days, copied to the clipboard), Copy link, Revoke | prospect audits | `.hq-doc-acts` buttons | `hq.reports.share` |
| Cover photos | Per client: source, filename, crop, note or error; red when it would print the blue grid (`coverSection` 3499; GET `/portal/<slug>/admin/cover`) | always | 4th `section.hq-sec`, `.hq-doc-cover` | `hq.reports.covers` |

All Reports buttons use `actionButton` (3635): the label switches to "Working…" while it runs, then a toast reports the result.

---

## Notes for writing anchors

- **Tabs with almost no data-* hooks: Reports, Clients, Today.**
  - Reports and Clients rows have no data-* attributes at all; Today has only `data-key` on rows. The proposed `hq.*` ids would need to be added, or matched by order plus class (`.hq-sec:nth-of-type`, `.hq-block`).
  - The "Client portals" sidebar link has no data-* attribute.
- **Attribute collision.** Vault view pills use `data-view="<id>"`, the same attribute as the tab sections (`section[data-view]`). Scope tab selectors to `section.pt-view[data-view=…]`.
- **Content is shared between screens.** The Content board, counter, deliveries and drawer are the same modules the client portal uses, so any anchor added there shows on both screens unless it is gated on `role()==='admin'`.
- **Things that only appear under conditions.** The playbook audit panel shows for the artist type only; the Sync banner only when there is a pending change; Client added and Previews to fix only when they have rows; the Unscheduled tray only on desktop, outside Agenda, when toggled on.
