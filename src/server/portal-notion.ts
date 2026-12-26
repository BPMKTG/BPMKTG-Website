/* ──────────────────────────────────────────────────────────────
   Client portal: everything that talks to Notion.

   SERVER ONLY. Nothing in src/pages imports this, so it never reaches
   a browser bundle. It is split out of the Pages Functions because the
   auth endpoint and the data endpoint both need the client lookup, and
   a second copy of that lookup is a second place for the slug rules to
   drift.

   Every function here returns already-whitelisted values. A raw Notion
   page object must not escape this file: that is the one rule that
   keeps a rate or an internal note from reaching the browser.

   The property readers and the paged query are exported, because
   report-data.ts and audit-data.ts read the same databases and a
   second copy of readRelation is a second place for a null to slip
   through. They are the safe half: each one takes a wrapped Notion
   value and hands back a plain one. The rule above is about the page
   objects, which still stop here.
   ────────────────────────────────────────────────────────────── */

import { postStats } from '../data/follow-rate';
import { clientType, type ClientTypeConfig } from '../data/client-types';
import { PREVIEW_FIELDS, itemPreview, type ItemPreview, type StoredPreview } from '../data/preview';
import { SLIDES_FIELD } from '../data/slides';
import { folderLinks } from './google-drive';
import { isValidSlug, normaliseSlug } from './portal-auth';
import { parseEmailList } from './portal-login';
import {
  CLIENT_FIELDS,
  CALENDAR_FIELDS,
  type PortalMoment,
  SNAPSHOT_FIELDS,
  isMetricProp,
  isVisibleToClient,
  cleanItemTitle,
  readMomentDeleted,
  cleanText,
  type PortalClient,
  type PortalCalendarItem,
  type PortalSnapshot,
} from '../data/portal';
import {
  CONTENT_FIELDS,
  type PortalContentItem,
  type PortalContentSchema,
  type PortalOption,
} from '../data/portal-content';

const NOTION_VERSION = '2022-06-28';

export const CLIENTS_DB = 'b495a24f-96c3-4108-8d78-106fd6228e14';
export const CALENDAR_DB = 'cb355a1b-fc2b-4550-86f2-f572b4a5040f';
export const SNAPSHOTS_DB = 'd34fe42f-89da-4260-b2b1-14f932b71124';

/** Notion pages 100 rows at a time. A long-running client could have a
 *  few hundred calendar rows, so every query follows the cursor. */
const PAGE_SIZE = 100;
/** Hard stop, so a runaway cursor cannot spin a Function forever. */
const MAX_PAGES = 12;

/* ── page ids ──────────────────────────────────────────────────── */

/**
 * Is this a Notion page id?
 *
 * Checked before any id taken from a URL reaches an API call or an R2
 * key. Notion writes them dashed and the API accepts either form, so
 * both are allowed and the dashes are dropped for comparison.
 */
export function isNotionId(raw: unknown): boolean {
  return typeof raw === 'string' && /^[0-9a-f]{32}$/.test(raw.replace(/-/g, '').toLowerCase());
}

/** The dashless, lowercase form. One id has one spelling, so a cache
 *  key or an R2 key built from it is stable. */
export function normaliseNotionId(raw: string): string {
  return raw.replace(/-/g, '').toLowerCase();
}

export const notionHeaders = (token: string) => ({
  Authorization: `Bearer ${token}`,
  'Notion-Version': NOTION_VERSION,
  'Content-Type': 'application/json',
});

/* ── property readers ──────────────────────────────────────────
   Notion wraps every value in a type tag. These pull a plain value
   out and return null rather than throwing when a property is absent,
   because "absent" is normal: an empty Notion cell and a property that
   was renamed look the same from here.
   ────────────────────────────────────────────────────────────── */

export type Prop = Record<string, any> | undefined;

export function readText(p: Prop): string | null {
  if (!p) return null;
  const parts = p.type === 'title' ? p.title : p.type === 'rich_text' ? p.rich_text : null;
  if (!Array.isArray(parts)) return null;
  // cleanText here rather than in the browser: a column filled with an
  // em dash means "nothing yet", and the whole payload is better off
  // never carrying the placeholder in the first place.
  return cleanText(parts.map((t: any) => t?.plain_text ?? '').join(''));
}

export function readSelect(p: Prop): string | null {
  return p?.type === 'select' ? cleanText(p.select?.name ?? null) : null;
}

export function readMultiSelect(p: Prop): string[] {
  if (p?.type !== 'multi_select' || !Array.isArray(p.multi_select)) return [];
  return p.multi_select.map((o: any) => String(o?.name ?? '')).filter(Boolean);
}

export function readCheckbox(p: Prop): boolean {
  return p?.type === 'checkbox' ? Boolean(p.checkbox) : false;
}

export function readUrl(p: Prop): string | null {
  if (p?.type !== 'url') return null;
  const raw = typeof p.url === 'string' ? p.url.trim() : '';
  if (!raw) return null;
  // Only http(s) reaches the browser. These render as links a client
  // clicks, and a javascript: or data: URL typed into Notion would
  // otherwise become a live link in their browser.
  return /^https?:\/\//i.test(raw) ? raw : null;
}

export function readDate(p: Prop): string | null {
  return p?.type === 'date' ? (p.date?.start ?? null) : null;
}

/** Related page ids, nothing else. A relation never carries the
 *  related page's own properties into the payload. */
export function readRelation(p: Prop): string[] {
  const r = p as any;
  if (r?.type !== 'relation' || !Array.isArray(r.relation)) return [];
  return r.relation.map((x: any) => String(x?.id ?? '')).filter(Boolean);
}

export function readNumber(p: Prop): number | null {
  if (p?.type !== 'number') return null;
  return typeof p.number === 'number' && Number.isFinite(p.number) ? p.number : null;
}

/** A formula whose result is a date or a date-shaped string. */
function readFormulaDate(p: Prop): string | null {
  if (p?.type !== 'formula') return null;
  const f = p.formula;
  if (!f) return null;
  if (f.type === 'date') return f.date?.start ?? null;
  if (f.type === 'string' && typeof f.string === 'string') {
    return /^\d{4}-\d{2}-\d{2}/.test(f.string.trim()) ? f.string.trim() : null;
  }
  return null;
}

/** How many moments outside the visible set we will go and fetch.
 *  Bounded so a calendar full of cross-links cannot turn one portal
 *  load into a hundred Notion calls. */
const MAX_MOMENT_FETCH = 25;

/** One page by id, or null. Never throws: a moment we cannot read is a
 *  step without a campaign label, not a dead portal. */
export async function fetchPage(token: string, id: string): Promise<any | null> {
  try {
    const res = await fetch(`https://api.notion.com/v1/pages/${id}`, { headers: notionHeaders(token) });
    if (!res.ok) {
      console.error('portal: moment fetch failed', id, res.status);
      return null;
    }
    return await res.json();
  } catch (err) {
    console.error('portal: moment fetch threw', id, err);
    return null;
  }
}

/* ── paged query ───────────────────────────────────────────────── */

export async function queryAll(
  token: string,
  databaseId: string,
  body: Record<string, unknown>,
): Promise<any[]> {
  const out: any[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < MAX_PAGES; page++) {
    // Notion answers 429 when it is asked too fast, and says how long
    // to wait. Waited out, up to three times, before it is a failure.
    let res: Response;
    for (let attempt = 0; ; attempt++) {
      res = await fetch(`https://api.notion.com/v1/databases/${databaseId}/query`, {
        method: 'POST',
        headers: notionHeaders(token),
        body: JSON.stringify({ ...body, page_size: PAGE_SIZE, start_cursor: cursor }),
      });
      if (res.status !== 429 || attempt >= 3) break;
      const after = Number(res.headers.get('Retry-After'));
      await new Promise((r) => setTimeout(r, Math.min(8000, after > 0 ? after * 1000 : 600 * 2 ** attempt)));
    }

    if (!res.ok) {
      // The body names the offending property, which is the only useful
      // thing when a name drifts. Logged, never returned: it can echo
      // values from the database.
      console.error('portal: notion query failed', databaseId, res.status, await res.text());
      throw new Error('notion query failed');
    }

    const data = (await res.json()) as { results?: any[]; has_more?: boolean; next_cursor?: string };
    out.push(...(data.results ?? []));
    if (!data.has_more || !data.next_cursor) break;
    cursor = data.next_cursor;
  }

  return out;
}

/** The Clients field the Content Vault's extra folders are typed
 *  into: one or more Drive folder links. */
export const ARCHIVE_FOLDERS_FIELD = 'Archive Folders';

/* ── client lookup ─────────────────────────────────────────────── */

export interface ClientRecord {
  pageId: string;
  /** The slug this client answers to, so a lookup by email can say
   *  which portal to open. */
  slug: string;
  portalEnabled: boolean;
  /** Addresses allowed to sign in to this client's portal, lowercased.
   *  Never leaves the server. */
  portalEmails: string[];
  /** The Clients row's `Brand Brief PDF`: our own file URL when a PDF
   *  was uploaded, somebody else's when a link was pasted, null when
   *  the client has no brief.
   *
   *  Deliberately NOT in CLIENT_FIELDS. It never ships raw; the data
   *  route hands it to readBrief() and what reaches the browser is the
   *  shaped `brief` object, which a link and a PDF both fit. */
  brandBriefUrl: string | null;
  /** The Clients row's `Playbook Audit`, as typed: the address of
   *  this client's own audit PDF, a link to one elsewhere, or null.
   *  Never ships raw: readClientAudit() turns it into what is shown. */
  playbookAuditUrl: string | null;
  /** What kind of client this is: an artist unless the Clients row
   *  says otherwise. Decides what the payload leaves out. */
  type: ClientTypeConfig;
  /** The Clients row's `Archive Folders`: extra Drive folders the
   *  Content Vault reads, which we do not own and cannot rename.
   *  Ours only. Deliberately NOT in CLIENT_FIELDS and not on
   *  `client`, so it is in nothing a client is sent. */
  archiveFolders: Array<{ id: string; link: string }>;
  client: PortalClient;
}

/**
 * The one Client whose Intake Slug matches, or null.
 *
 * Exactly one, deliberately. Two clients sharing a slug is a data
 * problem, and guessing between them would hand one client's portal to
 * the other.
 */
export async function findClientBySlug(token: string, slug: string): Promise<ClientRecord | null> {
  const results = await queryAll(token, CLIENTS_DB, {
    filter: { property: 'Intake Slug', rich_text: { equals: slug } },
  });

  if (results.length !== 1) {
    if (results.length > 1) console.error('portal: slug matches more than one client', slug);
    return null;
  }

  return shapeClient(results[0]);
}

/**
 * The one Client with this page id, or null.
 *
 * The report and audit routes are handed a snapshot or an audit id and
 * follow its Client relation, which is a page id rather than a slug.
 * Shaped through the same whitelist as every other client read.
 */
export async function findClientById(token: string, pageId: string): Promise<ClientRecord | null> {
  const page = await fetchPage(token, pageId);
  return page ? shapeClient(page) : null;
}

function shapeClient(page: any): ClientRecord {
  const p = page.properties ?? {};
  return {
    pageId: String(page.id),
    slug: normaliseSlug(readText(p['Intake Slug'])),
    portalEnabled: readCheckbox(p['Portal Enabled']),
    portalEmails: parseEmailList(readText(p['Portal Emails'])),
    brandBriefUrl: readUrl(p['Brand Brief PDF']),
    playbookAuditUrl: typeof p['Playbook Audit']?.url === 'string' && p['Playbook Audit'].url.trim()
      ? p['Playbook Audit'].url.trim() : null,
    type: clientType(readSelect(p[CLIENT_FIELDS[15]])),
    archiveFolders: folderLinks(p[ARCHIVE_FOLDERS_FIELD]),
    // Built field by field from CLIENT_FIELDS. Nothing else on the page
    // is read, so nothing else can ship.
    client: {
      artist: readText(p[CLIENT_FIELDS[0]]) ?? '',
      tier: readSelect(p[CLIENT_FIELDS[1]]),
      stage: readSelect(p[CLIENT_FIELDS[2]]),
      termStart: readDate(p[CLIENT_FIELDS[3]]),
      termEnd: readDate(p[CLIENT_FIELDS[4]]),
      announcement: readText(p[CLIENT_FIELDS[5]]),
      driveFolder: readUrl(p[CLIENT_FIELDS[6]]),
      contentVault: readUrl(p[CLIENT_FIELDS[7]]),
      roadmapLink: readUrl(p[CLIENT_FIELDS[8]]),
      accessComplete: readCheckbox(p[CLIENT_FIELDS[9]]),
      goals: readText(p[CLIENT_FIELDS[10]]),
      goalDeadline: readDate(p[CLIENT_FIELDS[11]]),
      goalInstagramFollowers: readNumber(p[CLIENT_FIELDS[12]]),
      goalSongsAt10k: readNumber(p[CLIENT_FIELDS[13]]),
      goalShowsPerMonth: readNumber(p[CLIENT_FIELDS[14]]),
      ...(readSelect(p[CLIENT_FIELDS[16]]) ? { footageStorage: readSelect(p[CLIENT_FIELDS[16]]) as string } : {}),
    },
  };
}

/* ── calendar ──────────────────────────────────────────────────── */

export async function fetchCalendar(
  token: string,
  clientPageId: string,
  artist: string,
): Promise<PortalCalendarItem[]> {
  // Notion filters the same way the visibility rule does. The rule runs
  // again below on every row, so a filter that silently stops matching
  // cannot widen what the client sees.
  const results = await queryAll(token, CALENDAR_DB, {
    filter: {
      and: [
        { property: 'Client', relation: { contains: clientPageId } },
        { property: 'Is Playbook', checkbox: { equals: false } },
        { property: 'Hide from Client', checkbox: { equals: false } },
        {
          or: [
            { property: 'Kind', select: { equals: 'Moment' } },
            { property: 'Type', select: { equals: 'Content' } },
            { property: 'Owner', select: { equals: 'Client' } },
            // Our own work, which the client reads and cannot change.
            // Hide from Client above still applies to it: a row we have
            // marked as ours alone stays ours alone.
            { property: 'Owner', select: { equals: 'Blueprint' } },
          ],
        },
      ],
    },
  });

  /* Pass one: shape every visible row, remembering which moment each
     step points at. The moment itself is resolved afterwards, because
     a step can reference a moment that is not in this result set. */
  type Raw = { item: PortalCalendarItem; momentId: string | null; gone: string | null };
  const raws: Raw[] = [];
  const byId = new Map<string, any>();

  for (const page of results) {
    byId.set(String(page.id), page);

    const p = page.properties ?? {};
    const row = {
      isPlaybook: readCheckbox(p['Is Playbook']),
      hideFromClient: readCheckbox(p['Hide from Client']),
      kind: readSelect(p['Kind']),
      type: readSelect(p['Type']),
      owner: readSelect(p['Owner']),
    };
    if (!isVisibleToClient(row)) continue;

    const { title, tentative } = cleanItemTitle(readText(p[CALENDAR_FIELDS[0]]) ?? '', artist);

    raws.push({
      momentId: readRelation(p[CALENDAR_FIELDS[13]])[0] ?? null,
      // Read here and never sent: only the deleted moment's name goes
      // on, and only on a row that has no live moment.
      gone: readMomentDeleted(readText(p['Notes'])),
      item: {
        id: String(page.id),
        title,
        tentative,
        kind: row.kind,
        momentType: readSelect(p[CALENDAR_FIELDS[2]]),
        // Date first, then the Auto Date formula. A step with no explicit
        // date is positioned by its offset from the moment it belongs to,
        // and the formula is where that lands.
        date: readDate(p[CALENDAR_FIELDS[3]]) ?? readFormulaDate(p['Auto Date']),
        status: readSelect(p[CALENDAR_FIELDS[4]]),
        type: row.type,
        owner: row.owner,
        playbook: readSelect(p[CALENDAR_FIELDS[7]]),
        phase: readSelect(p[CALENDAR_FIELDS[8]]),
        where: readText(p[CALENDAR_FIELDS[9]]),
        whyItMatters: readText(p[CALENDAR_FIELDS[10]]),
        venueCity: readText(p[CALENDAR_FIELDS[11]]),
        ticketLink: readUrl(p[CALENDAR_FIELDS[12]]),
        moment: null,
        streamsToDate: readNumber(p[CALENDAR_FIELDS[14]]),
        ticketsSold: readNumber(p[CALENDAR_FIELDS[15]]),
        capacity: readNumber(p[CALENDAR_FIELDS[16]]),
        flow: readSelect(p[CALENDAR_FIELDS[17]]),
        brief: readText(p[CALENDAR_FIELDS[18]]),
        asksNotes: readCheckbox(p[CALENDAR_FIELDS[19]]),
        clientNotes: readText(p[CALENDAR_FIELDS[20]]),
        // Only when it is: every row from before this field has no key.
        ...(readCheckbox(p[CALENDAR_FIELDS[21]]) ? { pending: true } : {}),
        ...(readRelation(p[CALENDAR_FIELDS[22]]).length ? { feeds: readRelation(p[CALENDAR_FIELDS[22]]) } : {}),
      },
    });
  }

  /* Pass two: resolve the moments. Most are already here, because a
     moment a client can see came back with the same query. The rest
     are fetched by id, capped, and each one is checked to belong to
     THIS client before anything from it is used. A relation is only
     ever as trustworthy as the row it points at. */
  const wanted = new Set(raws.map((r) => r.momentId).filter((id): id is string => !!id));
  const missing = [...wanted].filter((id) => !byId.has(id)).slice(0, MAX_MOMENT_FETCH);

  if (missing.length) {
    const fetched = await Promise.all(missing.map((id) => fetchPage(token, id)));
    for (const page of fetched) {
      // A moment in the trash is a deleted moment, not a campaign.
      if (!page || page.archived || page.in_trash) continue;
      const rel = readRelation((page.properties ?? {})['Client']);
      if (!rel.includes(clientPageId)) {
        console.error('portal: moment relation points outside this client', String(page.id));
        continue;
      }
      byId.set(String(page.id), page);
    }
  }

  const moments = new Map<string, PortalMoment>();
  for (const id of wanted) {
    const page = byId.get(id);
    if (!page) continue;
    const p = page.properties ?? {};
    const { title } = cleanItemTitle(readText(p[CALENDAR_FIELDS[0]]) ?? '', artist);
    // Four fields, built one at a time. Nothing else on the moment page
    // is read, so nothing else can ship.
    moments.set(id, {
      id,
      title,
      momentType: readSelect(p[CALENDAR_FIELDS[2]]),
      date: readDate(p[CALENDAR_FIELDS[3]]) ?? readFormulaDate(p['Auto Date']),
    });
  }

  const items: PortalCalendarItem[] = raws.map(({ item, momentId, gone }) => {
    // A moment does not belong to itself.
    if (momentId && item.kind !== 'Moment') {
      item.moment = moments.get(momentId) ?? null;
    }
    if (gone && !item.moment && item.kind !== 'Moment') item.momentGone = gone;
    return item;
  });

  // Undated rows sort last; the UI groups by month and needs a date.
  items.sort((a, b) => {
    if (!a.date && !b.date) return a.title.localeCompare(b.title);
    if (!a.date) return 1;
    if (!b.date) return -1;
    return a.date.localeCompare(b.date);
  });

  return items;
}

/* ── who may sign in ──────────────────────────────────────────── */

/**
 * The client whose portal this address opens, if any.
 *
 * Notion narrows the search; this code decides. `contains` would match
 * sean@seancomma.com inside notsean@seancomma.com, so every candidate
 * is checked again against the parsed list, exactly.
 *
 * Returns null for an address nobody has, an address on a client whose
 * portal is off, and an address on a client with no slug. The caller
 * must not be able to tell those apart.
 */
export async function findClientByEmail(token: string, email: string): Promise<ClientRecord | null> {
  if (!email) return null;

  const results = await queryAll(token, CLIENTS_DB, {
    filter: {
      and: [
        { property: 'Portal Enabled', checkbox: { equals: true } },
        { property: 'Portal Emails', rich_text: { contains: email } },
      ],
    },
  });

  const matches = results
    .map((page: any) => shapeClient(page))
    .filter((r) => r.portalEnabled && r.slug && r.portalEmails.includes(email));

  if (!matches.length) return null;
  if (matches.length > 1) {
    // One address on two clients is a data problem, not a login the
    // code should guess its way through.
    console.error('portal: one address is on more than one client', matches.map((m) => m.slug).join(','));
    return null;
  }
  return matches[0];
}

/** Every client an admin may switch to: portal on, slug set. Name and
 *  slug only, which is all the switcher draws. */
export async function fetchPortalClients(token: string): Promise<Array<{ slug: string; artist: string }>> {
  const results = await queryAll(token, CLIENTS_DB, {
    filter: { property: 'Portal Enabled', checkbox: { equals: true } },
  });

  return results
    .map((page: any) => shapeClient(page))
    .filter((r) => r.slug && isValidSlug(r.slug))
    .map((r) => ({ slug: r.slug, artist: r.client.artist || r.slug }))
    .sort((a, b) => a.artist.localeCompare(b.artist));
}

/** Every client whose portal is on, as whole records. Ours only:
 *  what the Content Vault's sync walks through. */
export async function fetchPortalRecords(token: string): Promise<ClientRecord[]> {
  const results = await queryAll(token, CLIENTS_DB, {
    filter: { property: 'Portal Enabled', checkbox: { equals: true } },
  });
  return results
    .map((page: any) => shapeClient(page))
    .filter((r) => r.slug && isValidSlug(r.slug))
    .sort((a, b) => (a.client.artist || a.slug).localeCompare(b.client.artist || b.slug));
}

/* ── one step, for the client's tick box ───────────────────────── */

/**
 * Who is asking for a row. Hide from Client decides what a client
 * sees and nothing else: one of us is never refused a row for it.
 * Every other refusal (another client's row, an archived one, a
 * playbook template) holds for everyone.
 */
export interface OwnedBy { admin?: boolean }

/**
 * Why a row was refused, in words, for one of us. Never sent to a
 * client: to them every refusal is the same 404.
 */
export async function whyRefused(token: string, clientPageId: string, pageId: string): Promise<string> {
  const page = await fetchPage(token, pageId);
  if (!page || page.object !== 'page') return 'Notion did not return that row. It may have been deleted, or Notion did not answer.';
  if (page.archived || page.in_trash) return 'That row is in the trash in Notion.';
  const p = page.properties ?? {};
  const owners = readRelation(p['Client']).map((id) => id.replace(/-/g, ''));
  if (!owners.includes(clientPageId.replace(/-/g, ''))) return 'That row is linked to a different client in Notion.';
  if (readCheckbox(p['Is Playbook'])) return 'That row is a playbook template, not a step on a calendar.';
  return 'That kind of row cannot be changed from here.';
}

/**
 * The one Campaign Calendar step with this id that this client owns.
 *
 * Returns null for a row that does not exist, belongs to someone else,
 * is hidden, is a playbook template, is a moment rather than a step, or
 * is ours rather than theirs. The caller turns every one of those into
 * the same 404, so a forged id cannot be used to probe what exists.
 *
 * Only the three fields the write needs come back. The whole page is
 * not shaped, because a step's Notes must not leave this file.
 */
export async function fetchOwnedStep(
  token: string,
  clientPageId: string,
  pageId: string,
  who: OwnedBy = {},
): Promise<{
  status: string | null; owner: string | null; date: string | null;
  asksNotes: boolean; clientNotes: string | null; feeds: string[];
  lastEditedBy: string | null;
} | null> {
  const page = await fetchPage(token, pageId);
  if (!page || page.object !== 'page' || page.archived) return null;

  const p = page.properties ?? {};
  const owners = readRelation(p['Client']).map((id) => id.replace(/-/g, ''));
  if (!owners.includes(clientPageId.replace(/-/g, ''))) {
    console.error('portal: step write aimed at another client', pageId);
    return null;
  }
  if (!who.admin && readCheckbox(p['Hide from Client'])) return null;
  if (readCheckbox(p['Is Playbook'])) return null;
  if (readSelect(p['Kind']) === 'Moment') return null;

  return {
    status: readSelect(p['Status']),
    owner: readSelect(p['Owner']),
    date: readDate(p['Date']),
    asksNotes: readCheckbox(p['Ask for Notes']),
    clientNotes: readText(p['Client Notes']),
    feeds: readRelation(p['Feeds']),
    lastEditedBy: readSelect(p['Last Edited By']),
  };
}

/**
 * A deliverable reaching Posted ticks the campaign step it hangs off,
 * and coming back off Posted un-ticks it.
 *
 * The two rows are one piece of work seen twice: the step says
 * "announce the show" and the card is the asset that announces it, so
 * a step still reading Not Started under a posted card is simply
 * wrong, and it is wrong on the client's own screen.
 *
 * Three things this deliberately does not do:
 *
 *   - it will not touch a step whose Status is Skipped or Moved. A
 *     step taken out of the plan stays out of it; a card posted
 *     against it does not quietly put it back.
 *   - it will not touch a moment. The relation can hold either, and a
 *     moment is a date, not a job that can be done.
 *   - un-ticking lands on Not Started, not on whatever the step held
 *     before. A checkbox that comes unchecked goes back to unchecked;
 *     remembering a half-finished state nobody asked us to keep would
 *     be a guess dressed up as a courtesy.
 *
 * Every id goes through fetchOwnedStep first, so a relation pointing
 * at another client's row is indistinguishable from one pointing at
 * nothing. The ids come out of Notion rather than off the request, but
 * the check is cheap and the alternative is trusting a join.
 */
export async function syncStepFromCard(
  token: string,
  clientPageId: string,
  campaign: readonly string[],
  posted: boolean,
  by: 'Blueprint' | 'Client',
): Promise<string[]> {
  const want = posted ? 'Done' : 'Not Started';
  const touched: string[] = [];
  for (const id of campaign) {
    // One of us posting a piece ticks its step whether or not the
    // client can see that step.
    const step = await fetchOwnedStep(token, clientPageId, id, { admin: by === 'Blueprint' });
    if (!step) continue;
    if (step.status === want) continue;
    if (step.status === 'Skipped' || step.status === 'Moved') continue;
    const ok = await patchCalendarPage(token, id, {
      Status: { select: { name: want } },
      'Last Edited By': { select: { name: by } },
    });
    if (ok) touched.push(id);
  }
  return touched;
}

/**
 * The one moment with this id that this client owns.
 *
 * Same shape of check as a step, with Kind read the other way round: a
 * cascade may only start from a moment, because a step has no steps of
 * its own and "move everything under this" would mean nothing.
 *
 * The title comes back because the confirm dialog names it, and a
 * client who can see a moment can already see its name.
 */
export async function fetchOwnedMoment(
  token: string,
  clientPageId: string,
  pageId: string,
  who: OwnedBy = {},
): Promise<{ title: string; date: string | null; dateEnd: string | null } | null> {
  const page = await fetchPage(token, pageId);
  if (!page || page.object !== 'page' || page.archived) return null;

  const p = page.properties ?? {};
  const owners = readRelation(p['Client']).map((id) => id.replace(/-/g, ''));
  if (!owners.includes(clientPageId.replace(/-/g, ''))) {
    console.error('portal: moment move aimed at another client', pageId);
    return null;
  }
  if (!who.admin && readCheckbox(p['Hide from Client'])) return null;
  if (readCheckbox(p['Is Playbook'])) return null;
  if (readSelect(p['Kind']) !== 'Moment') return null;

  const d = p['Date'] as any;
  return {
    title: readText(p['Item']) ?? '',
    date: readDate(p['Date']),
    dateEnd: d?.type === 'date' ? (d.date?.end ?? null) : null,
  };
}

/**
 * Every step hanging off one moment, for the cascade.
 *
 * Deliberately WIDER than what the client can see: a moment moving has
 * to take our steps and the hidden ones with it, or the plan in Notion
 * comes apart the moment a client drags a release. The client is never
 * shown these rows; they are only shifted by the same number of days
 * as the row they belong to.
 *
 * Playbook templates are excluded. They are the source the steps were
 * stamped from, and nothing on a real calendar should ever write to
 * them.
 */
export async function fetchMomentSteps(
  token: string,
  clientPageId: string,
  momentId: string,
): Promise<Array<{ id: string; status: string | null; date: string | null; dateEnd: string | null; feeds: string[] }>> {
  const results = await queryAll(token, CALENDAR_DB, {
    filter: {
      and: [
        { property: 'Client', relation: { contains: clientPageId } },
        { property: 'Moment', relation: { contains: momentId } },
        { property: 'Is Playbook', checkbox: { equals: false } },
      ],
    },
  });

  const out: Array<{ id: string; status: string | null; date: string | null; dateEnd: string | null; feeds: string[] }> = [];
  for (const page of results) {
    if (page.archived) continue;
    const p = page.properties ?? {};
    // A moment relating to itself would otherwise be shifted twice.
    if (readSelect(p['Kind']) === 'Moment') continue;
    const d = p['Date'] as any;
    out.push({
      id: String(page.id),
      status: readSelect(p['Status']),
      date: readDate(p['Date']),
      dateEnd: d?.type === 'date' ? (d.date?.end ?? null) : null,
      feeds: readRelation(p['Feeds']),
    });
  }
  return out;
}

/**
 * Write properties onto one Campaign Calendar row.
 *
 * The caller builds them and has already decided they are allowed:
 * a status checked against STEP_CLIENT_STATUSES, a date checked
 * against the rule for who may move what. Taking properties rather
 * than a named value is what lets every caller put them through the
 * same `stampEdit` a content write uses, instead of this file growing
 * a stamp of its own.
 *
 * Returns the row as Notion now holds it, so the browser is told what
 * landed rather than what was asked for.
 */
export async function patchCalendarPage(
  token: string,
  pageId: string,
  properties: Record<string, unknown>,
): Promise<{ status: string | null; date: string | null } | null> {
  try {
    const res = await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
      method: 'PATCH',
      headers: notionHeaders(token),
      body: JSON.stringify({ properties }),
    });
    if (!res.ok) {
      console.error('portal: calendar write failed', pageId, res.status, await res.text());
      return null;
    }
    const page = await res.json();
    const p = page.properties ?? {};
    return { status: readSelect(p['Status']), date: readDate(p['Date']) };
  } catch (err) {
    console.error('portal: calendar write threw', pageId, err);
    return null;
  }
}

/**
 * Sets properties on any page, and says whether it landed.
 *
 * Deliberately returns a boolean rather than the page: the publish
 * flow needs to know the write succeeded, not to read values back out
 * of a raw Notion object. Callers that want shaped values re-read
 * through the function that owns that shape.
 */
export async function patchPage(
  token: string,
  pageId: string,
  properties: Record<string, unknown>,
  label = 'page',
): Promise<boolean> {
  try {
    const res = await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
      method: 'PATCH',
      headers: notionHeaders(token),
      body: JSON.stringify({ properties }),
    });
    if (!res.ok) {
      console.error(`portal: ${label} write failed`, pageId, res.status, await res.text());
      return false;
    }
    return true;
  } catch (err) {
    console.error(`portal: ${label} write threw`, pageId, err);
    return false;
  }
}

/* ── snapshots ─────────────────────────────────────────────────── */

export async function fetchSnapshots(token: string, clientPageId: string): Promise<PortalSnapshot[]> {
  // Published is the switch that decides when a month's numbers are a
  // report rather than a half-filled row. A snapshot being built is
  // simply not in the payload, so nothing downstream has to know the
  // difference.
  const results = await queryAll(token, SNAPSHOTS_DB, {
    filter: {
      and: [
        { property: 'Client', relation: { contains: clientPageId } },
        { property: 'Published', checkbox: { equals: true } },
      ],
    },
    sorts: [{ property: 'Date', direction: 'ascending' }],
  });

  const out: PortalSnapshot[] = [];
  for (const page of results) {
    const p = page.properties ?? {};
    // Checked again here, not only in the filter above. A filter that
    // silently stops matching would publish every half-filled month.
    if (!readCheckbox(p[SNAPSHOT_FIELDS[5]])) continue;
    const metrics: Record<string, number> = {};

    // Only number-typed properties are even considered, and only those
    // whose names pass isMetricProp. Notes is text; nothing numeric in
    // this database is sensitive, but the rule is what keeps it that
    // way when someone adds a column.
    for (const [name, prop] of Object.entries(p)) {
      if (name === SNAPSHOT_FIELDS[3]) continue; // growth score, sent on its own
      const value = readNumber(prop as Prop);
      if (value === null) continue;
      if (!isMetricProp(name)) continue;
      metrics[name] = value;
    }

    out.push({
      date: readDate(p[SNAPSHOT_FIELDS[0]]),
      type: readSelect(p[SNAPSHOT_FIELDS[1]]),
      dataSource: readMultiSelect(p[SNAPSHOT_FIELDS[2]]),
      growthScore: readNumber(p[SNAPSHOT_FIELDS[3]]),
      summary: cleanText(readText(p[SNAPSHOT_FIELDS[4]])),
      win: cleanText(readText(p[SNAPSHOT_FIELDS[6]])),
      // Written by the publish endpoint and pointed at our own files
      // route. readUrl keeps it to http(s), so a value typed into
      // Notion by hand cannot become a javascript: link in a client's
      // browser.
      reportPdf: readUrl(p[SNAPSHOT_FIELDS[7]]),
      publishedAt: readDate(p[SNAPSHOT_FIELDS[8]]),
      metrics,
    });
  }
  return out;
}

/* ── Content Pipeline ──────────────────────────────────────────
   The first database a client can write to, so everything here is
   written twice over: the read filters on Hide from Client, and every
   write re-fetches the page and checks ownership again before it
   touches anything. A request is never trusted about which row it is
   allowed to change.
   ────────────────────────────────────────────────────────────── */

export const CONTENT_DB = '086468af-a36c-414a-9dd0-e13fca387a42';

/** What a Content Pipeline row records about its preview. These six
 *  fields are read here and are never sent: a page is sent
 *  `itemPreview`'s answer, which holds no key and no field name. */
export function readStoredPreview(properties: Record<string, any> | undefined): StoredPreview {
  const p = properties ?? {};
  const text = (name: string): string | null => (readText(p[name]) ?? '').trim() || null;
  return {
    status: readSelect(p[PREVIEW_FIELDS.status]),
    imageKey: text(PREVIEW_FIELDS.image),
    thumbKey: text(PREVIEW_FIELDS.thumb),
    videoKey: text(PREVIEW_FIELDS.video),
    source: text(PREVIEW_FIELDS.source),
    detail: text(PREVIEW_FIELDS.detail),
  };
}

/** One Notion page, shaped field by field into the client's view. */
function shapeContent(page: any): PortalContentItem {
  const p = page.properties ?? {};
  return {
    id: String(page.id),
    // Deliberately not cleanItemTitle: that one strips an artist
    // prefix and a "(tentative)" marker, which are campaign-calendar
    // conventions. A shoot code is whatever he typed, so it ships as
    // typed, trimmed and no more.
    title: (readText(p[CONTENT_FIELDS[0]]) ?? '').trim(),
    status: readSelect(p[CONTENT_FIELDS[1]]),
    bucket: readSelect(p[CONTENT_FIELDS[2]]),
    format: readMultiSelect(p[CONTENT_FIELDS[3]]),
    source: readSelect(p[CONTENT_FIELDS[4]]),
    filmBy: readDate(p[CONTENT_FIELDS[5]]),
    postDate: readDate(p[CONTENT_FIELDS[6]]),
    postedBy: readSelect(p[CONTENT_FIELDS[7]]),
    platforms: readMultiSelect(p[CONTENT_FIELDS[8]]),
    campaign: readRelation(p[CONTENT_FIELDS[9]]),
    shootCode: readText(p[CONTENT_FIELDS[10]]),
    onScreenText: readText(p[CONTENT_FIELDS[11]]),
    caption: readText(p[CONTENT_FIELDS[12]]),
    notes: readText(p[CONTENT_FIELDS[13]]),
    feedback: readText(p[CONTENT_FIELDS[14]]),
    footageLink: readUrl(p[CONTENT_FIELDS[15]]),
    editLink: readUrl(p[CONTENT_FIELDS[16]]),
    postLink: readUrl(p[CONTENT_FIELDS[17]]),
    media: readSelect(p[CONTENT_FIELDS[18]]),
    ...previewPart(readUrl(p[CONTENT_FIELDS[16]]), p, String(page.id)),
    // The post's own numbers, by name: they are not fields a client
    // can write, so they are not in CONTENT_FIELDS.
    ...postStats(readSelect(p[CONTENT_FIELDS[1]]), readNumber(p['Views']), readNumber(p['Follows'])),
    ...(hasSlideList(p) ? { multi: true as const } : {}),
  };
}

/** Does this row say it has a slide list? What the field holds is
 *  never used as an address: see slidesKey. */
export function hasSlideList(properties: Record<string, any> | undefined): boolean {
  return !!(readText((properties ?? {})[SLIDES_FIELD]) ?? '').trim();
}

/** `{ preview }` for a card whose Edit Link is a Drive file, and
 *  nothing at all for any other card. */
function previewPart(link: string | null, p: Record<string, any>, id: string): { preview?: ItemPreview } {
  const preview = itemPreview(link, readStoredPreview(p), id);
  return preview ? { preview } : {};
}

export async function fetchContent(
  token: string,
  clientPageId: string,
): Promise<PortalContentItem[]> {
  // Failing soft, and only here. The Content Pipeline is one database
  // among four, and a client whose portal went dark because that one
  // is not shared with the integration yet would lose their calendar
  // and their reports too. A read that fails shows nothing; it is the
  // ownership checks on the WRITE side that must never degrade.
  let results: any[];
  try {
    results = await queryAll(token, CONTENT_DB, {
      filter: {
        and: [
          { property: 'Client', relation: { contains: clientPageId } },
          { property: 'Hide from Client', checkbox: { equals: false } },
        ],
      },
    });
  } catch (err) {
    console.error('portal: content fetch failed', err);
    return [];
  }

  // The filter is belt; this is braces. If the filter ever stops
  // matching the way we think it does, a hidden row still cannot ship.
  return results
    .filter((page: any) => !readCheckbox((page.properties ?? {})['Hide from Client']))
    // A delivery (a photo set or a footage batch we owe) is a row in
    // this database and is not a post. It is never on a board, a
    // calendar or a count: fetchContentAndDeliveries hands those to
    // the one screen that draws them.
    .filter((page: any) => !isDeliveryRow(page))
    .map(shapeContent);
}

/** Is this Content Pipeline page a delivery? The column is a select
 *  that is blank on every post. Kept local so this file does not
 *  import the deliveries module, which imports from here. */
function isDeliveryRow(page: any): boolean {
  return !!readSelect((page?.properties ?? {})['Deliverable']);
}

/**
 * One client's Content Pipeline, as posts and as raw delivery pages,
 * from a single query. The posts are exactly what fetchContent
 * returns. The delivery pages are left unshaped for
 * src/server/deliveries.ts, which knows what one is.
 */
export async function fetchContentAndDeliveries(
  token: string,
  clientPageId: string,
): Promise<{ content: PortalContentItem[]; deliveryPages: any[] }> {
  let results: any[];
  try {
    results = await queryAll(token, CONTENT_DB, {
      filter: {
        and: [
          { property: 'Client', relation: { contains: clientPageId } },
          { property: 'Hide from Client', checkbox: { equals: false } },
        ],
      },
    });
  } catch (err) {
    console.error('portal: content fetch failed', err);
    return { content: [], deliveryPages: [] };
  }
  const visible = results.filter((page: any) => !readCheckbox((page.properties ?? {})['Hide from Client']));
  return {
    content: visible.filter((page: any) => !isDeliveryRow(page)).map(shapeContent),
    deliveryPages: visible.filter(isDeliveryRow),
  };
}

/**
 * The select and multi-select options, read from the live schema.
 *
 * Buckets are Sean's own vocabulary and he will add more. Reading them
 * at runtime means a new bucket shows up in his portal the moment he
 * adds it in Notion, with its colour, and no deploy.
 */
export async function fetchContentSchema(token: string): Promise<PortalContentSchema> {
  const empty: PortalContentSchema = { bucket: [], format: [], platforms: [], status: [], media: [] };
  try {
    const res = await fetch(`https://api.notion.com/v1/databases/${CONTENT_DB}`, {
      headers: notionHeaders(token),
    });
    if (!res.ok) {
      console.error('portal: content schema fetch failed', res.status);
      return empty;
    }
    const db = (await res.json()) as any;
    const props = db.properties ?? {};
    const opts = (name: string): PortalOption[] => {
      const p = props[name];
      const list = p?.type === 'select' ? p.select?.options
        : p?.type === 'multi_select' ? p.multi_select?.options
        : null;
      if (!Array.isArray(list)) return [];
      return list.map((o: any) => ({ name: String(o?.name ?? ''), color: String(o?.color ?? 'default') }))
        .filter((o: PortalOption) => o.name);
    };
    return {
      bucket: opts('Bucket'),
      format: opts('Format'),
      platforms: opts('Platforms'),
      status: opts('Status'),
      media: opts('Media'),
    };
  } catch (err) {
    console.error('portal: content schema fetch threw', err);
    return empty;
  }
}

/**
 * The one content row with this id that belongs to this client.
 *
 * Returns null for a row that does not exist, belongs to someone else,
 * or is hidden. The caller turns every one of those into the same 404,
 * so a forged id cannot be used to probe which rows exist.
 */
export async function fetchOwnedContent(
  token: string,
  clientPageId: string,
  pageId: string,
  who: OwnedBy = {},
): Promise<{ page: any; item: PortalContentItem } | null> {
  const page = await fetchPage(token, pageId);
  if (!page || page.object !== 'page' || page.archived) return null;

  const p = page.properties ?? {};
  const owners = readRelation(p['Client']).map((id) => id.replace(/-/g, ''));
  if (!owners.includes(clientPageId.replace(/-/g, ''))) {
    console.error('portal: content write aimed at another client', pageId);
    return null;
  }
  if (!who.admin && readCheckbox(p['Hide from Client'])) return null;
  // A delivery is ours from start to finish and is changed from HQ's
  // own endpoint. Through this one a client could "approve" it.
  if (isDeliveryRow(page)) return null;

  return { page, item: shapeContent(page) };
}

/** PATCH one page's properties. Properties are built by the caller
 *  from CLIENT_EDITABLE; nothing from the request reaches Notion
 *  except as a value inside one of those. */
export async function updateContentPage(
  token: string,
  pageId: string,
  properties: Record<string, unknown>,
): Promise<PortalContentItem | null> {
  try {
    const res = await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
      method: 'PATCH',
      headers: notionHeaders(token),
      body: JSON.stringify({ properties }),
    });
    if (!res.ok) {
      console.error('portal: content update failed', pageId, res.status, await res.text());
      return null;
    }
    return shapeContent(await res.json());
  } catch (err) {
    console.error('portal: content update threw', pageId, err);
    return null;
  }
}

export async function createContentPage(
  token: string,
  properties: Record<string, unknown>,
): Promise<PortalContentItem | null> {
  try {
    const res = await fetch('https://api.notion.com/v1/pages', {
      method: 'POST',
      headers: notionHeaders(token),
      body: JSON.stringify({ parent: { database_id: CONTENT_DB }, properties }),
    });
    if (!res.ok) {
      console.error('portal: content create failed', res.status, await res.text());
      return null;
    }
    return shapeContent(await res.json());
  } catch (err) {
    console.error('portal: content create threw', err);
    return null;
  }
}
