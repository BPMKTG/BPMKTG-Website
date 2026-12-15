/* ──────────────────────────────────────────────────────────────
   Client To-Dos in Notion: read, add, change, tick, archive.

   The only file that knows the database's property names. Every write
   that names a page id goes through fetchOwnedTodo first, which is the
   one place that decides whether a to-do belongs to the client whose
   portal the request came through.
   ────────────────────────────────────────────────────────────── */

import type { PortalTodo, TodoParty, TodoPatch } from '../data/todos';
import {
  fetchCalendar, fetchPage, normaliseNotionId, notionHeaders, queryAll,
  readCheckbox, readDate, readRelation, readSelect, readText,
} from './portal-notion';

export const TODOS_DB = '42fc8be8-be72-8154-b670-e481925e6cfc';

const P = {
  text: 'To-Do',
  client: 'Client',
  done: 'Done',
  skipped: 'Skipped',
  due: 'Due',
  addedBy: 'Added By',
  doneBy: 'Done By',
  doneAt: 'Done At',
  moment: 'Moment',
  notes: 'Notes',
  assigned: 'Assigned To',
  source: 'Source',
} as const;

const party = (raw: string | null): TodoParty | null =>
  (raw === 'Client' || raw === 'Blueprint' ? raw : null);

function readTitle(p: Record<string, any> | undefined): string {
  const parts = Array.isArray(p?.title) ? p!.title : [];
  return parts.map((t: any) => t?.plain_text ?? '').join('').trim();
}

export function shapeTodo(page: any): PortalTodo {
  const p = page?.properties ?? {};
  return {
    id: String(page?.id ?? ''),
    text: readTitle(p[P.text]),
    done: readCheckbox(p[P.done]),
    // Ticked in Notion as well as skipped: it got done.
    skipped: readCheckbox(p[P.skipped]) && !readCheckbox(p[P.done]),
    due: (readDate(p[P.due]) ?? '').slice(0, 10) || null,
    addedBy: party(readSelect(p[P.addedBy])),
    doneBy: party(readSelect(p[P.doneBy])),
    doneAt: readDate(p[P.doneAt]),
    momentId: readRelation(p[P.moment])[0] ?? null,
    note: readText(p[P.notes]) ?? '',
    created: typeof page?.created_time === 'string' ? page.created_time : null,
  };
}

/**
 * Every to-do of one client that is on them to do.
 *
 * Filtered by the Client relation in the query itself, so another
 * client's row is never fetched, let alone sent. Assigned To is
 * "Client" on everything the portal makes; a row somebody assigned to
 * Blueprint by hand in Notion is ours, and stays out.
 */
export async function fetchTodos(token: string, clientPageId: string): Promise<PortalTodo[]> {
  const pages = await queryAll(token, TODOS_DB, {
    filter: { property: P.client, relation: { contains: clientPageId } },
    sorts: [{ timestamp: 'created_time', direction: 'ascending' }],
  });
  return pages
    .filter((page) => readSelect(page?.properties?.[P.assigned]) !== 'Blueprint')
    .map(shapeTodo)
    .filter((t) => t.id && t.text);
}

/**
 * One to-do, if it is this client's. Null otherwise, whatever the
 * reason: not a to-do, another client's, archived, or not there.
 */
export async function fetchOwnedTodo(
  token: string, clientPageId: string, id: string,
): Promise<PortalTodo | null> {
  // The id comes off the address. Anything that is not a page id is
  // never put into a Notion URL.
  if (!/^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(id)) return null;
  const page = await fetchPage(token, id);
  if (!page || page.archived || page.in_trash) return null;
  const parent = page.parent?.database_id;
  if (typeof parent !== 'string' || normaliseNotionId(parent) !== normaliseNotionId(TODOS_DB)) return null;
  const mine = normaliseNotionId(clientPageId);
  const clients = readRelation(page.properties?.[P.client]).map(normaliseNotionId);
  if (!clients.includes(mine)) return null;
  if (readSelect(page.properties?.[P.assigned]) === 'Blueprint') return null;
  return shapeTodo(page);
}

const rich = (text: string) => (text ? [{ text: { content: text } }] : []);

/** The properties a patch turns into. `who` is read off the session by
 *  the caller and is what a tick or a skip is stamped with: Done By and
 *  Done At say who closed it and when, whichever way it was closed. */
export function todoProperties(patch: TodoPatch, who: TodoParty, now = new Date()): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  if (patch.text !== undefined) props[P.text] = { title: rich(patch.text) };
  if (patch.due !== undefined) props[P.due] = { date: patch.due ? { start: patch.due } : null };
  if (patch.momentId !== undefined) props[P.moment] = { relation: patch.momentId ? [{ id: patch.momentId }] : [] };
  if (patch.note !== undefined) props[P.notes] = { rich_text: rich(patch.note) };
  if (patch.done !== undefined || patch.skipped !== undefined) {
    const closed = !!patch.done || !!patch.skipped;
    props[P.done] = { checkbox: !!patch.done };
    if (patch.skipped !== undefined) props[P.skipped] = { checkbox: patch.skipped };
    props[P.doneBy] = { select: closed ? { name: who } : null };
    props[P.doneAt] = { date: closed ? { start: now.toISOString() } : null };
  }
  return props;
}

export async function createTodo(
  token: string, clientPageId: string, patch: TodoPatch, who: TodoParty,
): Promise<PortalTodo | null> {
  const properties = {
    ...todoProperties({ ...patch, done: undefined, skipped: undefined }, who),
    [P.client]: { relation: [{ id: clientPageId }] },
    [P.done]: { checkbox: false },
    [P.addedBy]: { select: { name: who } },
    [P.assigned]: { select: { name: 'Client' } },
    [P.source]: { select: { name: 'Portal' } },
  };
  try {
    const res = await fetch('https://api.notion.com/v1/pages', {
      method: 'POST',
      headers: notionHeaders(token),
      body: JSON.stringify({ parent: { database_id: TODOS_DB }, properties }),
    });
    if (!res.ok) {
      console.error('todos: create failed', res.status, await res.text());
      return null;
    }
    return shapeTodo(await res.json());
  } catch (err) {
    console.error('todos: create threw', err);
    return null;
  }
}

async function patchTodoPage(token: string, id: string, body: Record<string, unknown>, label: string): Promise<any | null> {
  try {
    const res = await fetch(`https://api.notion.com/v1/pages/${id}`, {
      method: 'PATCH',
      headers: notionHeaders(token),
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      console.error(`todos: ${label} failed`, id, res.status, await res.text());
      return null;
    }
    return await res.json();
  } catch (err) {
    console.error(`todos: ${label} threw`, id, err);
    return null;
  }
}

export async function updateTodo(
  token: string, id: string, patch: TodoPatch, who: TodoParty,
): Promise<PortalTodo | null> {
  const page = await patchTodoPage(token, id, { properties: todoProperties(patch, who) }, 'update');
  return page ? shapeTodo(page) : null;
}

/** Delete is an archive: the page goes to Notion's trash, where it can
 *  be put back, and stops being returned by any query. */
export async function archiveTodo(token: string, id: string): Promise<boolean> {
  return (await patchTodoPage(token, id, { archived: true }, 'archive')) !== null;
}

/** Is this id one of the moments this client's own calendar shows
 *  them? Anything else is another client's row, a step, or one we hid. */
export async function isClientMoment(
  token: string,
  record: { pageId: string; client: { artist: string } },
  momentId: string,
): Promise<boolean> {
  const calendar = await fetchCalendar(token, record.pageId, record.client.artist);
  const want = normaliseNotionId(momentId);
  return calendar.some((i) => i.momentType && i.id && normaliseNotionId(i.id) === want);
}
