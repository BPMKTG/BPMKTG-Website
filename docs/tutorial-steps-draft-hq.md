# Tutorial steps: draft for Blueprint HQ (Phase 3)

Drafted 15 Dec 2026 for Mason to write the final text from, in the same shape
as the client draft. Nothing here is in the registry yet and none of the
anchors exist in HQ yet. The HQ launch switch is off and stays off until Mason
asks for it.

## How much text fits

The box is the same one clients see, so the limits are the same:

- **Title:** 32 characters at most.
- **Body:** aim for 140 characters, 180 at most. Two short sentences.
- Plain text only. No line breaks, links or bold.

## What to send back

One block per step or icon, in this shape. Leave out any you want dropped.

    id: hq.today.rows
    title: What is due
    body: Every step, post and next action that is late, due today or due this week.

The first-time prompt needs a title and a body too (`id: prompt`).

HQ is one screen for every client, so there are no per-client-type versions.
Where a feature only exists for artists or gyms, it is marked.

## Marks used below

- **Data:** only appears when there is something to show. Skipped and not counted until then.
- **Desktop:** only on a computer. Skipped on a phone.
- **Artist / Gym:** only when a client of that type is showing.
- **Detail page:** on a page you open from the tab, so it has its own short tutorial, like a platform page in Reports on the client side.

---

## Today (8 steps)

| # | Anchor id | Feature | What it does | Marks |
|---|---|---|---|---|
| 1 | `hq.shell.nav` | The tabs | Side menu on a computer, a bar that scrolls sideways on a phone. Moves between the eight tabs. | |
| 2 | `hq.shell.search` | Search | Finds clients, moments, steps and content from any tab. | |
| 3 | `hq.today.strip` | Next two weeks | The moments coming up for every client in the next 14 days. Each opens that client's calendar. | |
| 4 | `hq.today.added` | Client added | Moments and steps a client added from their portal. Confirm or skip each one before it joins our plan. | Data |
| 5 | `hq.today.owed` | Posts this month | One chip per client: posted out of planned. Red when the month is under 15 or over 25. | Artist |
| 6 | `hq.today.filters` | Whose work | Mine, Clients' or All. | |
| 7 | `hq.today.clients` | One client at a time | Narrows the list to one client or a few, with a count beside each name. Goes back to All on a reload. | Data |
| 8 | `hq.today.rows` | What is due | Overdue, due today and this week. Tick one off, or use the clock to snooze or skip it. | Data |

### Info icons on Today

| Anchor id | Feature | What it does |
|---|---|---|
| `hq.today.groupBy` | Group by | By date, or by campaign to read each rollout as one list. Remembered on this browser. |
| `hq.today.snooze` | The clock menu | Tomorrow, next week, pick a date, or Mark as skipped. |
| `hq.today.previews` | Previews to fix | Drive files we could not make a preview of, with the reason. Open the file or try again. (Data) |
| `hq.shell.notifications` | Notifications | Turns notifications on or off for this device, and picks which kinds. |

## Clients (5 steps on the list, 7 on a client's page)

| # | Anchor id | Feature | What it does | Marks |
|---|---|---|---|---|
| 1 | `hq.clients.cards` | One card per client | Every Onboarding and Active client. Open a card for their page. | |
| 2 | `hq.clients.health` | Health dot | Green, amber or red. The main reason is written on the card when it is not green. | |
| 3 | `hq.clients.term` | Term bar | Which month of the term they are in. | Data |
| 4 | `hq.clients.next` | Next moment | Their next moment and how many days away it is, or that none is booked. | |
| 5 | `hq.clients.stats` | The numbers | Overdue on us, overdue on them, posts this week, this month's total, and the last report. | |
| 1 | `hq.client.viewAs` | View as client | Opens their portal as they see it. Anything changed there is saved as ours. | Detail page |
| 2 | `hq.client.facts` | Where they are | Stage, tier, rate, term, and what is overdue on each side. | Detail page |
| 3 | `hq.client.links` | Links | Their folders, brand kit and socials, and where their brand brief is uploaded. | Detail page |
| 4 | `hq.client.waiting` | What we are waiting on | Their open steps, soonest first. | Detail page |
| 5 | `hq.client.todos` | To-dos | To-dos added by hand. Anything added here shows on their Home. | Detail page |
| 6 | `hq.client.content` | Their content | The content board for this client, with a switch to their own ideas. | Detail page |
| 7 | `hq.client.reports` | Reports | Their months: draft, or published with the PDF. | Detail page |

### Info icons on Clients

| Anchor id | Feature | What it does |
|---|---|---|
| `hq.clients.rate` | Rate step-up | How many days until their rate goes up. (Data) |
| `hq.client.why` | Why this color | Every reason behind the health dot. (Data) |
| `hq.client.brief` | Brand brief | Upload or replace the PDF, paste a link, or remove it. Shows in their Files tab. |
| `hq.client.comingUp` | Coming up | The next 14 items on their calendar. |
| `hq.client.tutorial` | Tutorial | Which people have been offered the tutorial, and where each one stopped. |

## Calendar (8 steps, 7 on a phone)

| # | Anchor id | Feature | What it does | Marks |
|---|---|---|---|---|
| 1 | `hq.calendar.who` | Which clients | All clients or any set of them. The dot is the color on their items. Shared with Content, and remembered. | |
| 2 | `hq.calendar.views` | Month / Week / Agenda | Three ways to see the same plan. A phone opens on Agenda. | |
| 3 | `hq.calendar.quickViews` | Quick views | Everything, Content only, My week, Campaigns. | |
| 4 | `hq.calendar.layers` | Layers | Turns kinds of item on and off, including No piece yet, for steps that still need a post. | |
| 5 | `hq.calendar.grid` | The days | Open anything for its details, tick steps off, or drag to another day on a computer. | |
| 6 | `hq.calendar.addStep` | Add a step | The + on a day adds a step by hand for any client. | |
| 7 | `hq.calendar.tray` | Unscheduled | Pieces with no post date. Drag one onto a day. | Desktop |
| 8 | `hq.calendar.legend` | The "?" key | What the colors, dashed outlines and arrow mean. | |

### Info icons on Calendar

| Anchor id | Feature | What it does |
|---|---|---|
| `hq.calendar.filters` | Filters | Bucket, campaign and status. |
| `hq.calendar.clash` | Busy day mark | Two clients are both busy on this day. (Data) |
| `hq.drawer.title` | Edit in place | Select the title, brief or notes to change them. Saves to Notion. |
| `hq.drawer.brief` | Brief | What the step is meant to be. The client can read this one. |
| `hq.drawer.internal` | Notes (internal) | Only Blueprint sees these. |
| `hq.drawer.clientNotes` | Their notes | What the client wrote for a step that asks for input. (Data) |
| `hq.drawer.feeds` | Pieces this feeds | For a film session: which pieces it is filmed for. (Data) |
| `hq.drawer.skip` | Mark as skipped | Takes the step off the plan, with any pieces still Planned for it. Undo lasts a few seconds. |
| `hq.drawer.vault` | In the Vault | The files linked to this moment, and what is missing. (Data) |
| `hq.drawer.delete` | Delete step | Only for steps added by hand. Asks first. (Data) |
| `hq.drawer.deleteMoment` | Delete moment | Added 20 Dec 2026, not yet worded by Mason. On a moment's drawer. Removes the moment, its open steps and their planned posts; finished work stays, marked "Moment deleted". Asks first. (Data) |
| `hq.today.clientDeleted` | Client deleted a moment | Added 20 Dec 2026, not yet worded by Mason. On Today, under "Client added: confirm". Shows when a client deletes a moment from their portal: which one, what went with it, what stayed. "Got it" clears it. (Data) |
| `hq.addStep.kind` | What kind, and who does it | Sets whose list the step lands on, and whether it makes a post. |

Moving a moment moves its whole campaign and asks first. That is worth a line in
step 5 or an icon of its own (`hq.calendar.move`).

## Content (6 steps)

| # | Anchor id | Feature | What it does | Marks |
|---|---|---|---|---|
| 1 | `hq.content.who` | Which clients | The same client filter as Calendar. | |
| 2 | `hq.content.counter` | The month's count | Each client's pieces planned and posted against the 15 to 25 a month. Open the line to see every piece. | Artist |
| 3 | `hq.content.deliveries` | Deliveries | Photo sets and footage batches we owe, by competition. Add one, move its stage, or add its link. | Gym |
| 4 | `hq.content.filters` | Filters | Media, who it waits on, who posts, moment, month, and search. | |
| 5 | `hq.content.lanes` | One lane per moment | Each moment's pieces from Plan to Posted. | Data |
| 6 | `hq.content.cards` | Cards | Open a card for everything about it. Drag it between stages, or use Move to on a phone. | Data |

### Info icons on Content

| Anchor id | Feature | What it does |
|---|---|---|
| `hq.content.missing` | Create missing pieces | Makes the pieces that steps still owe, for the months you pick. |
| `hq.content.trim` | Trim or move | Suggests what to cut or move when a month is over the cap. (Data) |
| `hq.content.addPiece` | Add a piece | Adds one when a month is short. (Data) |
| `hq.content.ownToggle` | Client's own content | Shows each client's own posts as one more lane. |
| `hq.card.editLink` | Edit link | Paste the link to the cut. A Drive file shows as a preview they can watch in the portal. |
| `hq.card.status` | Status | Moves the piece. Ready for Review puts it in front of the client. |
| `hq.card.slides` | Slides | Builds a carousel or story: paste links, then drag them into order. (Data) |
| `hq.card.thread` | Feedback | The notes between us and the client. They see what is written here. |

## Vault (5 steps on the list, 7 in one client's Vault)

| # | Anchor id | Feature | What it does | Marks |
|---|---|---|---|---|
| 1 | `hq.vault.clients` | One card per client | Every client's Vault and how it is doing. | |
| 2 | `hq.vault.state` | Sync state | When it last matched their Drive folder, and whether anything went wrong. | |
| 3 | `hq.vault.stats` | The numbers | Files, keepers, unsorted, needing a moment, and missing from Drive. | |
| 4 | `hq.vault.sync` | Sync now | Brings in what is new in Drive. Drive itself is never changed. | |
| 5 | `hq.vault.open` | Open | Goes into that client's Vault. | |
| 1 | `hq.vault.views` | Ways in | Keepers, Unsorted, By moment, Needs a moment and more. | Detail page |
| 2 | `hq.vault.search` | Search | Finds by name, moment, tag or note. | Detail page |
| 3 | `hq.vault.filters` | Filters | Kind, orientation, moment, rating, source, tag, used and held. | Detail page |
| 4 | `hq.vault.select` | Select several | Pick files to star, tag, rate, set a moment, hold, or use in a post. | Detail page |
| 5 | `hq.vault.files` | The files | Open one to see it large and edit everything about it. | Detail page |
| 6 | `hq.vault.needs` | Needs a moment | Files we could not place. Confirm the guess, type the moment, or say there is none. | Detail page, Data |
| 7 | `hq.vault.announce` | Announce delivery | Tells the client their media from a moment is ready. It sends them a notification. | Detail page, Data |

Steps 6 and 7 live in the "Needs a moment" and "By moment" views. The tutorial
would switch to each view to show them, then put you back, as it does on Content.

### Info icons on Vault

| Anchor id | Feature | What it does |
|---|---|---|
| `hq.vault.notices` | Folder warnings | A Drive folder that is not shared, not found or not set. (Data) |
| `hq.vault.rating` | Rating | A file that is rated or starred counts as a keeper, and leaves Unsorted. |
| `hq.vault.hold` | Hold for | Puts a file aside for a post that is coming, so it is not used twice. |
| `hq.vault.unreleased` | Unreleased | Marks music that is not out yet. |
| `hq.vault.use` | Use in a post | Makes a new idea with the picked files as its slides. |

## Playbooks (7 steps)

| # | Anchor id | Feature | What it does | Marks |
|---|---|---|---|---|
| 1 | `hq.playbooks.types` | Client types | Artists and gyms have their own sets of playbooks. | |
| 2 | `hq.playbooks.showing` | Whose version | The master as it is, or the version one client gets with their changes in it. | |
| 3 | `hq.playbooks.pills` | Pick a playbook | The number is how many steps it has. | |
| 4 | `hq.playbooks.timeline` | The steps | Edit one to change it for every client on that playbook. | |
| 5 | `hq.playbooks.apply` | Apply to a moment | Lays a playbook's steps onto a moment. You see every step before anything is created. | |
| 6 | `hq.playbooks.review` | Changes to review | Master changes that are not in running campaigns yet. Pick which ones to apply. | Data |
| 7 | `hq.playbooks.new` | New playbook | Starts one from a name, a kind of moment and a first step. | |

### Info icons on Playbooks

| Anchor id | Feature | What it does |
|---|---|---|
| `hq.playbooks.audit` | Playbook Audit | The general PDF every artist sees, and custom ones per client. (Artist) |
| `hq.playbooks.overrides` | A client's overrides | Their approved changes, drafts and requests. Shows when a client is picked. (Data) |
| `hq.playbooks.overrideType` | Kinds of change | Reword, shift the timing, reassign, add a step, or skip one. |
| `hq.playbooks.offset` | Offset | How many days before or after the moment a step happens. |
| `hq.playbooks.flow` | Flow | Who makes it and who posts it. This decides whose list it lands on. |
| `hq.playbooks.asksNotes` | Ask for notes | Gives the client a notes box on this step. |
| `hq.playbooks.retired` | Retired steps | Steps taken out of a playbook. Restore one at any time. (Data) |
| `hq.sync.future` | Future campaigns only | Leaves running campaigns as they are. (Data) |
| `hq.sync.undo` | Undo last sync | Puts back every row the last sync changed. (Data) |

## Pipeline (6 steps)

| # | Anchor id | Feature | What it does | Marks |
|---|---|---|---|---|
| 1 | `hq.pipeline.totals` | The totals | Monthly revenue, what is out in proposals, and how many of three client spots are filled. | |
| 2 | `hq.pipeline.new` | New lead | Adds a lead with where they came from and the next action. | |
| 3 | `hq.pipeline.stages` | Stages | Lead through to Active, then Paused and Ended. Sorted by next action date. | |
| 4 | `hq.pipeline.card` | A card | Rate, tier, source and next action. The date turns red when it is late. | Data |
| 5 | `hq.pipeline.drag` | Move a stage | Drag a card to its new stage. Works on a phone too. | Data |
| 6 | `hq.pipeline.edit` | Edit | Change the next action, its date or the stage. A due next action shows on Today. | Data |

### Info icons on Pipeline

| Anchor id | Feature | What it does |
|---|---|---|
| `hq.pipeline.ended` | Ended | Closed by default. Open it to see past clients. |

## Reports (6 steps)

| # | Anchor id | Feature | What it does | Marks |
|---|---|---|---|---|
| 1 | `hq.reports.drafts` | Drafts | Months that are not published. What is still missing is listed on each one. | |
| 2 | `hq.reports.preview` | Preview | Opens the report as it will print. | Data |
| 3 | `hq.reports.publish` | Publish | Puts the month in their portal, then emails them and notifies their phone. The email cannot be undone. | Data |
| 4 | `hq.reports.published` | Published | The last 24 months that went out, and whether each email is on record. | |
| 5 | `hq.reports.audits` | Growth audits | Audits for clients and prospects. Preview one or make its PDF. | |
| 6 | `hq.reports.covers` | Cover photos | The photo each client's report prints with. Red means it would print without one. | |

### Info icons on Reports

| Anchor id | Feature | What it does |
|---|---|---|
| `hq.reports.gaps` | Not written yet | Red blocks publishing. The others only leave a gap. (Data) |
| `hq.reports.regenerate` | Regenerate PDF | Makes the PDF again after a change. Does not email anyone. (Artist, Data) |
| `hq.reports.numbers` | Publish numbers | For clients with no PDF: puts the numbers in their portal. (Gym, Data) |
| `hq.reports.share` | Share link | A link to an audit for a prospect. Lasts 30 days, and can be revoked. (Data) |

---

## Totals

| Tab | Steps | Detail page | Info icons |
|---|---|---|---|
| Today | 8 | | 4 |
| Clients | 5 | 7 | 5 |
| Calendar | 8 | | 11 |
| Content | 6 | | 8 |
| Vault | 5 | 7 | 5 |
| Playbooks | 7 | | 9 |
| Pipeline | 6 | | 1 |
| Reports | 6 | | 4 |
| **All** | **51** | **14** | **47** |

## Decided by Mason, 15 Dec 2026

1. **Detail pages.** A client's page and a client's Vault each get their own
   short tutorial, started from "Tutorial for this page" while you are on them.
   The full HQ tutorial covers the eight tabs only.
2. **No first-time prompt on those two pages.** The "New" dot is enough.

## Still to decide

1. **Icons on walkthrough steps.** The client side also puts an icon on 14
   walkthrough steps. Mark any HQ step that should have one.
