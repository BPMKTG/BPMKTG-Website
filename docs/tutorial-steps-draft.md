# Tutorial steps: draft for the client portal

Drafted 12 Dec 2026 for Mason to write the final text from. The registry
(`src/data/tutorial.ts`) already holds every walkthrough step below with
placeholder words, and each one is anchored and working.

## How much text fits

Measured on a phone 375 wide and 812 tall, where the box is a sheet along
the bottom:

| Body length | Box height | Share of the screen |
|---|---|---|
| 140 characters | 219 px | 27% |
| 180 characters | 242 px | 30% |
| 220 characters | 264 px | 33% |

- **Title:** 32 characters at most. That is one line on a phone.
- **Body:** aim for 140 characters, 180 at most. Two short sentences.
  220 still fits, but on a small phone it starts to crowd the feature.
- Plain text only. No line breaks, links or bold.

## What to send back

One line per step, in this shape. Leave out any step you want dropped.

    id: home.todos
    title: Your to-dos
    body: What is on you in the next two weeks. Tick one off when it is done.

For different words for one client type, add a second block with the
same id and `type: cheer-gym` (or `type: artist`). Whatever you leave out
falls back to the default.

The first-time prompt needs a title and a body too (`id: prompt`).

## Marks used below

- **Data:** only appears once the client has that data. Skipped and not counted until then.
- **Desktop:** only on a computer. Skipped on a phone.
- **Artist / Gym:** only for that client type.
- **Side:** only on one side of a switch (explained by the step on the switch).

---

## Home (8 steps)

| # | Anchor id | Feature | What it does | Marks |
|---|---|---|---|---|
| 1 | `shell.nav` | The tabs | Side menu on a computer, bottom bar on a phone. Moves between the seven tabs. | |
| 2 | `home.term` | Term bar | Which month of the term this is, the dates, and a progress bar. | Data |
| 3 | `home.goals` | 90-day goals | The goals and how close each one is, with days left. Artist and Gym get different goals. | Data |
| 4 | `home.kpis` | Numbers strip | Up to four headline numbers from the latest report. Each opens its detail in Reports. | Data |
| 5 | `home.todos` | Your to-dos | Steps and posts that are the client's in the next two weeks, plus to-dos they added. Tick to mark done. | |
| 6 | `home.todos.add` | Add a to-do | Adds a to-do of their own, with an optional date, moment and note. | |
| 7 | `home.comingUp` | Coming up | What Blueprint is doing for them in the next two weeks. | |
| 8 | `shell.account` | Their menu | Notifications, the tutorial and Log out. | |

Info icons: weekly tally ("N of M done this week"), "Mark as posted" on a to-do row, announcement band (Data), the install card, tier badge.

## Calendar (7 steps, 6 on a phone)

| # | Anchor id | Feature | What it does | Marks |
|---|---|---|---|---|
| 1 | `calendar.views` | Month / Week / Agenda | Three ways to see the same calendar. A phone opens on Agenda. | |
| 2 | `calendar.adds` | Add a to-do, Add a moment | A to-do of their own, or a moment to plan with a playbook. | |
| 3 | `calendar.quickViews` | Quick views | Everything, Content only, My week, Campaigns. | |
| 4 | `calendar.layers` | Layers | Turns kinds of item on and off: Moments, Blueprint posts, You post, Film days, Your to-dos, Blueprint's work. | |
| 5 | `calendar.legend` | The "?" key | What the colours, dashed outlines and the arrow mean. | |
| 6 | `calendar.grid` | The days | Tap anything to open it, tick their own steps and to-dos, plus on each day adds a to-do. On a computer, drag their own items to another day. | |
| 7 | `calendar.trayToggle` | Unscheduled | Pieces with no post date. Opens a tray to drag from onto a day. | Desktop |

Info icons: bucket, campaign and status filters; "+N more" on a busy day; locked items ("Blueprint handles this one"); moving a moment and its steps; the notes box on a step; "Plan this with a playbook" in a moment.

## Content (6 steps on My Content, 5 on Campaigns)

| # | Anchor id | Feature | What it does | Marks |
|---|---|---|---|---|
| 1 | `content.review` | Needs your review | Cuts waiting on the client. Approve, or Request changes with a note. | Data |
| 2 | `content.counter` | This month | How many pieces Blueprint is making this month and how many are live. | Artist |
| 2 | `content.deliveries` | What we are finishing | Every delivery by competition and how far along it is. | Gym, Data |
| 3 | `content.sides` | My Content / Campaigns | The switch between their own content and what Blueprint makes for each moment. This is the step that says the other side exists. | |
| 4 | `content.own.views` | Ideas / Pipeline / Posted | Three views of their own content. | Side: My Content |
| 5 | `content.own.newIdea` | New idea | Adds an idea, with a bucket and optional dates. | Side: My Content |
| 6 | `content.own.board` | Their board | Cards by bucket or by stage. Open a card for everything about it. Drag between columns on a computer. | Side: My Content |
| 4 | `content.campaigns.filters` | Filters | Media, who it waits on, who posts, moment, month, and search. | Side: Campaigns |
| 5 | `content.campaigns.lanes` | One lane per moment | Each moment's pieces from Plan to Posted. | Side: Campaigns |

Info icons: inside a card (status, caption, on-screen text, footage link, post link, feedback notes, "More about this piece"); Add footage; Mark as posted; "I filmed it"; the slides viewer; search and bucket filter on My Content.

## Vault (6 steps)

Only for clients whose Vault is set up. The whole tab is skipped otherwise.

| # | Anchor id | Feature | What it does | Marks |
|---|---|---|---|---|
| 1 | `vault.head` | Content Vault | Every photo and clip, with the file count and when it last synced. | |
| 2 | `vault.views` | Ways in | Keepers, Never posted, Vertical video, Hero shots, By moment, Finished, Everything. | |
| 3 | `vault.search` | Search | Finds by name, moment, tag or note. | |
| 4 | `vault.filtersToggle` | Filters | Kind, orientation, moment, rating, source, tag, used, held. | |
| 5 | `vault.select` | Select | Pick several files to star, tag, or use in a post. | |
| 6 | `vault.body` | The files | Tap one to see it large. Star the ones they love. | |

Info icons: the star; "Use in a post"; tags and notes in the viewer; the gaps strip on a moment (Photos / Vertical / Horizontal); "Open original".

## Playbooks (6 steps)

| # | Anchor id | Feature | What it does | Marks |
|---|---|---|---|---|
| 1 | `playbooks.intro` | What a playbook is | The one-line explanation at the top. | |
| 2 | `playbooks.audit` | The Playbook Audit | Why their playbooks are built this way. View or download. | Data |
| 3 | `playbooks.pills` | Their playbooks | Pick a playbook to read it. | |
| 4 | `playbooks.timeline` | The steps | Each step: how far ahead, what it is, yours or ours, and "Changed for you". | |
| 5 | `playbooks.request` | Request a change | Asks Blueprint to change a step for them. | |
| 6 | `playbooks.requests` | Changes you have asked for | Their requests and where each stands. | |

Info icons: the "Changed for you" tag; the "Add a moment" sheet (which moment, playbook choices, the preview of steps).

## Reports (7 steps on the overview, 4 on a detail page)

| # | Anchor id | Feature | What it does | Marks |
|---|---|---|---|---|
| 1 | `reports.snapshot` | Pick a month | Which report to show and what to compare it to. | Data |
| 2 | `reports.documents` | Documents | Monthly reports and growth audits as PDFs. | Data |
| 3 | `reports.fromMason` | From Mason | The written note for the month. | Data |
| 4 | `reports.headline` | The headline | The four numbers that matter most, with the change. | Data |
| 5 | `reports.growthScore` | Growth score | One score out of 40. | Data |
| 6 | `reports.platforms` | By platform | Every number, platform by platform. | Data |
| 7 | `reports.detailLink` | Detail | The way into a platform's own page. This is the step that says the detail pages exist. | Data |
| 1 | `reports.back` | All reports | The way back to the overview. | Detail page |
| 2 | `reports.detail.tabs` | Pick a number | Which number the chart shows. | Detail page |
| 3 | `reports.detail.chart` | Over time | How that number has moved, report by report. | Detail page |
| 4 | `reports.detail.table` | Every metric | Everything tracked on that platform, with the change. | Detail page |

A client with no report yet sees none of these; the tab is passed over in the full tutorial.

Info icons: the Shows section and its detail page (Artist, Data); the baseline note; the "what this means" tips on metric cards (these already exist).

## Files (up to 4 steps)

| # | Anchor id | Feature | What it does | Marks |
|---|---|---|---|---|
| 1 | `files.brief` | Brand brief | Opens their brand brief. | Data |
| 2 | `files.drive` | Drive folder | Everything shot and cut for them. | Data |
| 3 | `files.vault` | Content Vault | A shortcut to the Vault. | Data |
| 4 | `files.roadmap` | Roadmap | The plan for their term. | Data |

Fewer than five because the tab only holds these four cards. No info icons suggested.
