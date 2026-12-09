/* ──────────────────────────────────────────────────────────────
   Editing a calendar card from HQ: reading the row and writing it.

   The rules are in src/data/card-edit.ts. This is the part that talks
   to Notion, and the part that keeps a film session and the pieces it
   feeds on the same day.
   ────────────────────────────────────────────────────────────── */

import { FILM_SESSION, richRuns, storedItemTitle, type CardEdit } from '../data/card-edit';
import { planFilmLinks } from '../data/pieces';
import {
  CALENDAR_DB, CONTENT_DB, fetchPage, normaliseNotionId, readCheckbox, readDate, readRelation,
  readSelect, readText,
} from './portal-notion';
import { fetchClientCalendar, fetchLinkedPieces, patchRow, type Editor } from './pieces';

export const FEEDS_PROP = 'Feeds';

export interface OwnedCard {
  id: string;
  kind: string | null;
  flow: string | null;
  rawTitle: string;
  brief: string;
  notes: string;
  date: string | null;
  feeds: string[];
  /** One of us added it by hand, so one of us may delete it. */
  handAdded: boolean;
}

const inDb = (page: any, db: string): boolean => {
  const parent = page?.parent?.database_id;
  return typeof parent === 'string' && normaliseNotionId(parent) === normaliseNotionId(db);
};

const ofClient = (page: any, clientPageId: string): boolean =>
  readRelation(page?.properties?.['Client']).map(normaliseNotionId).includes(normaliseNotionId(clientPageId));

/**
 * One Campaign Calendar row, if it is this client's.
 *
 * A step or a moment, hidden from the client or not: this is our own
 * screen. Never a playbook's master row, and never a page from any
 * other database, whoever it belongs to.
 */
export async function fetchOwnedCard(
  token: string, clientPageId: string, id: string,
): Promise<OwnedCard | null> {
  const page = await fetchPage(token, id);
  if (!page || page.object !== 'page' || page.archived || page.in_trash) return null;
  if (!inDb(page, CALENDAR_DB) || !ofClient(page, clientPageId)) return null;
  const p = page.properties ?? {};
  if (readCheckbox(p['Is Playbook'])) return null;
  return {
    id: String(page.id),
    kind: readSelect(p['Kind']),
    flow: readSelect(p['Flow']),
    rawTitle: readText(p['Item']) ?? '',
    brief: readText(p['Brief']) ?? '',
    notes: readText(p['Notes']) ?? '',
    date: readDate(p['Date']),
    feeds: readRelation(p[FEEDS_PROP]),
    handAdded: readCheckbox(p['Added by Hand']),
  };
}

/** Is this a Content Pipeline row of this client's? */
export async function isClientPiece(token: string, clientPageId: string, id: string): Promise<boolean> {
  const page = await fetchPage(token, id);
  if (!page || page.object !== 'page' || page.archived || page.in_trash) return false;
  return inDb(page, CONTENT_DB) && ofClient(page, clientPageId);
}

/** May this card be given pieces to feed? Only a film session. */
export const canFeed = (card: Pick<OwnedCard, 'kind' | 'flow'>): boolean =>
  card.kind === 'Step' && card.flow === FILM_SESSION;

/** The properties an edit turns into, and nothing it did not name. */
export function cardProperties(edit: CardEdit, card: OwnedCard, artist: string): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  if (edit.title !== undefined) {
    props.Item = { title: richRuns(storedItemTitle(edit.title, card.rawTitle, artist)) };
  }
  if (edit.brief !== undefined) props.Brief = { rich_text: richRuns(edit.brief) };
  if (edit.notes !== undefined) props.Notes = { rich_text: richRuns(edit.notes) };
  if (edit.feeds !== undefined) props[FEEDS_PROP] = { relation: edit.feeds.map((id) => ({ id })) };
  return props;
}

/**
 * Put these pieces' Film By on a day.
 *
 * A piece linked to a film session is filmed on that session's day, so
 * the two never disagree: this runs when a piece is linked, and again
 * whenever the session moves. Returns how many were written.
 */
export async function setFilmBy(
  token: string, pieceIds: readonly string[], day: string | null, by: Editor, budget = 12,
): Promise<number> {
  if (!day) return 0;
  let n = 0;
  for (const id of pieceIds.slice(0, Math.max(0, budget))) {
    const ok = await patchRow(token, id, {
      'Film By': { date: { start: day.slice(0, 10) } },
      'Last Edited By': { select: { name: by } },
    }, 'moving a piece’s film day with its session');
    if (!ok) break;
    n++;
  }
  return n;
}

/** Film sessions that moved: their pieces' Film By goes with them. */
export async function followFilmSessions(
  token: string,
  sessions: ReadonlyArray<{ date: string | null; feeds?: readonly string[] }>,
  by: Editor, budget = 12,
): Promise<number> {
  let n = 0;
  for (const s of sessions) {
    if (!s.feeds?.length || !s.date) continue;
    n += await setFilmBy(token, s.feeds, s.date, by, budget - n);
    if (n >= budget) break;
  }
  return n;
}

/**
 * Link the pieces a playbook made to the film sessions they wait on.
 *
 * Run after pieces are created. It reads the client's steps and pieces
 * and links only where the plan is unambiguous (see planFilmLinks). It
 * adds to what a session already feeds and never removes. A failure
 * here is logged and nothing else: the pieces exist either way, and
 * the link can be made by hand on the card.
 */
export async function linkFilmSessions(
  token: string, clientPageId: string, artist: string,
): Promise<number> {
  try {
    const [cal, pieces] = await Promise.all([
      fetchClientCalendar(token, clientPageId, artist),
      fetchLinkedPieces(token, clientPageId),
    ]);
    const links = planFilmLinks(cal.steps, pieces);
    const bySession = new Map<string, string[]>();
    for (const l of links) bySession.set(l.sessionId, [...(bySession.get(l.sessionId) ?? []), l.pieceId]);
    let n = 0;
    for (const [sessionId, pieceIds] of [...bySession].slice(0, 8)) {
      const was = cal.steps.find((s) => s.id === sessionId)?.feeds ?? [];
      const ok = await patchRow(token, sessionId, {
        [FEEDS_PROP]: { relation: [...was, ...pieceIds].map((id) => ({ id })) },
      }, 'linking a film session to its pieces');
      if (ok) n += pieceIds.length;
    }
    return n;
  } catch (err) {
    console.error('card: linking film sessions threw', err);
    return 0;
  }
}

/**
 * Link pieces that were just made to the film sessions they wait on,
 * from what the caller already holds. Notion's lists take a few
 * seconds to show a new row, so asking it again straight after a
 * write would miss the very pieces this is for.
 */
export async function linkMade(
  token: string,
  links: ReadonlyArray<{ sessionId: string; pieceId: string; was: readonly string[] }>,
): Promise<number> {
  const bySession = new Map<string, { was: readonly string[]; add: string[] }>();
  for (const l of links) {
    const at = bySession.get(l.sessionId) ?? { was: l.was, add: [] };
    at.add.push(l.pieceId);
    bySession.set(l.sessionId, at);
  }
  let n = 0;
  for (const [sessionId, { was, add }] of [...bySession].slice(0, 8)) {
    try {
      const ids = [...new Set([...was, ...add])];
      const ok = await patchRow(token, sessionId, {
        [FEEDS_PROP]: { relation: ids.map((id) => ({ id })) },
      }, 'linking a film session to its pieces');
      if (ok) n += add.length;
    } catch (err) {
      console.error('card: linking a film session threw', sessionId, err);
    }
  }
  return n;
}
