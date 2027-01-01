/* ──────────────────────────────────────────────────────────────
   Playbook sync: the Notion and storage side.

   SERVER ONLY.

   The plan is made in src/data/playbook-sync.ts. This file reads
   what the plan is made from, turns the rows a person ticked into a
   job, runs that job a batch at a time, and can take it back.

   Three things are kept in the bucket, under a prefix no client
   session can read:

     record.json     the playbooks as last synced. What "edited by
                     hand" is measured against.
     jobs/<id>.json  one sync: every write it will make, what each
                     row held before, and how far it has got.
     last.json       which job was the most recent.

   A job is written whole before its first write to Notion. No
   bucket, no job, and then no write: the sync refuses rather than
   run without a way back.
   ────────────────────────────────────────────────────────────── */

import { clientType } from '../data/client-types';
import { isDeliverableFlow, piecesForStep, sessionFeeding, type PieceStep } from '../data/pieces';
import {
  effectivePlaybook, type MasterStep, type PlaybookOverride,
} from '../data/playbooks';
import {
  planSync, recordOf,
  type SyncClient, type SyncInput, type SyncMoment, type SyncPiece, type SyncPlan, type SyncRow, type SyncStep,
} from '../data/playbook-sync';
import { cleanItemTitle } from '../data/portal';
import { linkMade } from './card-edit';
import { pieceProperties, shapePiece, shapeStep } from './pieces';
import { shapeUpStep } from './playbook-update';
import { fetchMasters, fetchOverrides, stepProperties } from './playbooks';
import {
  CALENDAR_DB, CLIENTS_DB, CONTENT_DB, notionHeaders, queryAll, readCheckbox, readDate, readRelation,
  readSelect, readText, readUrl,
} from './portal-notion';

const flat = (id: unknown): string => String(id ?? '').replace(/-/g, '').toLowerCase();

/* ── reading ──────────────────────────────────────────────────── */

export interface SyncState extends Omit<SyncInput, 'today' | 'record'> {
  /** Each client's portal slug, for dropping its cache afterwards. */
  slugs: Record<string, string>;
}

/** Everything the plan is made from: every client's campaigns, every
 *  master, every override, and the pipeline rows that count. */
export async function readSyncState(token: string): Promise<SyncState> {
  const [clientRows, calRows, masters, overrides, contentRows] = await Promise.all([
    queryAll(token, CLIENTS_DB, {}),
    queryAll(token, CALENDAR_DB, { filter: { property: 'Is Playbook', checkbox: { equals: false } } }),
    fetchMasters(token),
    fetchOverrides(token),
    queryAll(token, CONTENT_DB, { filter: { or: [
      { property: 'Campaign', relation: { is_not_empty: true } },
      { property: 'Posted By', select: { equals: 'Blueprint' } },
    ] } }),
  ]);

  const clients: SyncClient[] = [];
  const slugs: Record<string, string> = {};
  const names = new Map<string, string>();
  for (const page of clientRows) {
    const p = page.properties ?? {};
    const title = Object.values(p).find((v: any) => v?.type === 'title') as any;
    const name = (readText(title) ?? '').trim();
    if (!name) continue;
    const type = clientType(readSelect(p['Client Type']));
    clients.push({ id: String(page.id), name, typeId: type.id, typeNotion: type.id === 'artist' ? null : type.notion,
      deliveries: !!type.features.deliveries });
    names.set(flat(page.id), name);
    const slug = (readText(p['Intake Slug']) ?? '').trim().toLowerCase();
    if (slug) slugs[flat(page.id)] = slug;
  }

  const moments: SyncMoment[] = [];
  const steps: SyncStep[] = [];
  for (const page of calRows) {
    if (page.archived || page.in_trash) continue;
    const p = page.properties ?? {};
    if (readCheckbox(p['Is Playbook'])) continue;
    const clientId = readRelation(p['Client'])[0];
    if (!clientId || !names.has(flat(clientId))) continue;
    const kind = readSelect(p['Kind']);
    if (kind === 'Moment') {
      moments.push({
        id: String(page.id), clientId,
        title: cleanItemTitle(readText(p['Item']) ?? '', names.get(flat(clientId)) ?? '').title,
        date: readDate(p['Date']), momentType: readSelect(p['Moment Type']),
        hidden: readCheckbox(p['Hide from Client']),
      });
    } else if (kind === 'Step') {
      steps.push({ ...shapeUpStep(page), clientId });
    }
  }

  const pieces: SyncPiece[] = [];
  for (const page of contentRows) {
    if (page.archived || page.in_trash) continue;
    const p = page.properties ?? {};
    // A delivery is not a piece: it is counted in no month.
    if (readSelect(p['Deliverable'])) continue;
    const clientId = readRelation(p['Client'])[0];
    if (!clientId) continue;
    const row = shapePiece(page);
    pieces.push({
      id: row.id, clientId, title: row.title, status: row.status, postDate: row.postDate,
      filmBy: row.filmBy, postedBy: row.postedBy ?? null, notes: row.notes ?? null, campaign: row.campaign,
      hasWork: !!(readUrl(p['Footage Link']) || readUrl(p['Edit Link'])),
    });
  }
  return { clients, moments, steps, pieces, masters, overrides, slugs };
}

/* ── the bucket ───────────────────────────────────────────────── */

export interface SyncBucket {
  put(key: string, value: string, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ text(): Promise<string> } | null>;
  delete(key: string): Promise<unknown>;
}

export const SYNC_PREFIX = 'hq/playbook-sync/';
export const RECORD_KEY = `${SYNC_PREFIX}record.json`;
export const LAST_KEY = `${SYNC_PREFIX}last.json`;
export const jobKey = (id: string) => `${SYNC_PREFIX}jobs/${id}.json`;
export const isJobId = (v: unknown): v is string => typeof v === 'string' && /^[0-9TZ-]{15,40}$/.test(v);

async function getJson<T>(bucket: SyncBucket, key: string): Promise<T | null> {
  try {
    const obj = await bucket.get(key);
    return obj ? JSON.parse(await obj.text()) as T : null;
  } catch (err) {
    console.error('sync: reading', key, 'threw', err);
    return null;
  }
}
const putJson = (bucket: SyncBucket, key: string, value: unknown) =>
  bucket.put(key, JSON.stringify(value), { httpMetadata: { contentType: 'application/json' } });

export interface SyncRecord { version: 1; at: string; by: string; how: string; masters: MasterStep[] }

export const readRecord = (bucket: SyncBucket) => getJson<SyncRecord>(bucket, RECORD_KEY);
/** Put the record back as a job found it: the one before, or none. */
export const restoreRecord = (bucket: SyncBucket, was: SyncRecord | null) =>
  (was ? putJson(bucket, RECORD_KEY, was) : bucket.delete(RECORD_KEY));
export const writeRecord = (bucket: SyncBucket, masters: readonly MasterStep[], by: string, how: string, at: string) =>
  putJson(bucket, RECORD_KEY, { version: 1, at, by, how, masters: recordOf(masters) } satisfies SyncRecord);

/* ── a job ────────────────────────────────────────────────────── */

export type SyncOp =
  | { kind: 'patch'; row: string; target: 'step' | 'piece'; id: string; title: string;
      set: Record<string, unknown>; restore: Record<string, unknown>;
      /** In words, for the log: field, old, new. */
      log: Array<{ field: string; from: string | null; to: string | null }>;
      done?: boolean; undone?: boolean; failed?: boolean }
  | { kind: 'add'; row: string; clientId: string; momentId: string; title: string;
      /** The moment's name: a piece is titled from it. */
      momentTitle: string | null;
      properties: Record<string, unknown>;
      /** Pipeline rows to make once the step exists. */
      owes: boolean;
      made?: { step: string; pieces: string[] };
      done?: boolean; undone?: boolean; failed?: boolean };

export interface SyncJob {
  version: 1;
  id: string;
  at: string;
  by: string;
  catchup: boolean;
  state: 'running' | 'done' | 'undoing' | 'undone';
  ops: SyncOp[];
  /** How many rows of the preview this job applies. */
  rows: number;
  /** The record this job replaces, and the one it leaves. */
  recordBefore: SyncRecord | null;
  recordAfter: MasterStep[];
  /** The portal slugs of the clients whose rows it touches, for
   *  their caches. */
  slugs: string[];
  finished?: string;
  undone?: string;
}

const text = (v: string | null) => ({ rich_text: v ? chunks(v) : [] });
const chunks = (v: string) => {
  const out: Array<{ text: { content: string } }> = [];
  for (let i = 0; i < v.length && out.length < 6; i += 2000) out.push({ text: { content: v.slice(i, i + 2000) } });
  return out;
};
const select = (v: string | null) => ({ select: v ? { name: v } : null });
const date = (v: string | null) => ({ date: v ? { start: v.slice(0, 10) } : null });
const num = (v: string | null) => ({ number: v === null ? null : Number(v) });
const stamp = { 'Last Edited By': select('Blueprint') };

/** The property a field of the plan is written to. A field that is
 *  not listed here is never written. */
function stepProp(field: string, to: string | null): Record<string, unknown> {
  switch (field) {
    case 'Item': return { Item: { title: [{ text: { content: (to ?? '').slice(0, 200) } }] } };
    case 'Status': return { Status: select(to) };
    case 'Date': return { Date: date(to) };
    case 'Offset (days)': return { 'Offset (days)': num(to) };
    case 'Pieces': return { Pieces: num(to) };
    case 'Priority': return { Priority: select(to) };
    case 'Default Media': return { 'Default Media': select(to) };
    case 'Phase': return { Phase: select(to) };
    case 'Flow': return { Flow: select(to) };
    case 'Owner': return { Owner: select(to) };
    case 'Brief': return { Brief: text(to) };
    case 'Where': return { Where: text(to) };
    case 'Why It Matters': return { 'Why It Matters': text(to) };
    default: return {};
  }
}

const withNote = (notes: string | null | undefined, line: string): string => {
  const was = (notes ?? '').trimEnd();
  if (was.split('\n').some((l) => l.trim() === line)) return was;
  return was ? `${was}\n${line}` : line;
};

/**
 * The job a set of ticked rows becomes.
 *
 * Built from a plan made a moment ago from Notion, never from what
 * the browser sent: the browser says which rows, by key, and nothing
 * about what they hold. Several rows on one step become one write.
 */
export function buildJob(
  plan: SyncPlan, ticked: ReadonlySet<string>, state: SyncState,
  meta: { id: string; at: string; by: string; record: SyncRecord | null },
): SyncJob {
  const stepOf = new Map(state.steps.map((s) => [flat(s.id), s]));
  const pieceOf = new Map(state.pieces.map((p) => [flat(p.id), p]));
  const momentOf = new Map(state.moments.map((m) => [flat(m.id), m]));
  const clientOf = new Map(state.clients.map((c) => [flat(c.id), c]));
  const rows = plan.rows.filter((r) => ticked.has(r.key) && !r.locked);

  const stepOps = new Map<string, Extract<SyncOp, { kind: 'patch' }>>();
  const pieceOps = new Map<string, Extract<SyncOp, { kind: 'patch' }>>();
  const ops: SyncOp[] = [];
  const clients = new Set<string>();

  for (const r of rows) {
    clients.add(flat(r.clientId));
    if (r.kind === 'add' && r.add) {
      const client = clientOf.get(flat(r.clientId));
      const moment = momentOf.get(flat(r.momentId));
      if (!client || !moment) continue;
      const eff = effectivePlaybook(state.masters, state.overrides,
        state.masters.find((m) => flat(m.id) === flat(r.add!.masterId))?.playbook ?? '', client.id)
        .find((e) => flat(e.masterId) === flat(r.add!.masterId));
      if (!eff) continue;
      ops.push({
        kind: 'add', row: r.key, clientId: client.id, momentId: moment.id, title: eff.title,
        properties: {
          ...stepProperties({
            title: eff.title, playbook: eff.playbook, phase: eff.phase, offset: eff.offset, date: r.add.date,
            flow: eff.flow, owner: eff.owner, type: eff.type, notes: eff.notes, where: eff.where, why: eff.why,
            priority: eff.priority, defaultMedia: eff.defaultMedia, pieces: eff.pieces,
            brief: eff.brief, asksNotes: eff.asksNotes,
          }, client.id, moment.id, { hidden: moment.hidden }),
          'Master Step ID': text(r.add.masterId),
          ...(client.typeNotion ? { 'Client Type': select(client.typeNotion) } : {}),
        },
        momentTitle: moment.title,
        // Only a step that is a post owes a piece. A client task, a
        // film session or anything else is a step and nothing more.
        owes: !client.deliveries && isDeliverableFlow(eff.flow),
      });
      continue;
    }

    const step = stepOf.get(flat(r.stepId));
    if (!step) continue;
    let op = stepOps.get(flat(step.id));
    if (!op) {
      op = { kind: 'patch', row: r.key, target: 'step', id: step.id, title: step.title, set: { ...stamp }, restore: {}, log: [] };
      stepOps.set(flat(step.id), op);
      ops.push(op);
    }
    for (const c of r.changes) {
      Object.assign(op.set, stepProp(c.field, c.to));
      Object.assign(op.restore, stepProp(c.field, c.from));
      op.log.push({ field: c.field, from: c.from, to: c.to });
    }
    if (r.note) {
      op.set.Notes = text(withNote(step.notes, r.note));
      op.restore.Notes = text(step.notes ?? null);
      op.log.push({ field: 'Notes', from: null, to: r.note });
    }
    for (const pc of r.pieces) {
      const piece = pieceOf.get(flat(pc.id));
      if (!piece) continue;
      let pop = pieceOps.get(flat(piece.id));
      if (!pop) {
        pop = { kind: 'patch', row: r.key, target: 'piece', id: piece.id, title: piece.title, set: { ...stamp }, restore: {}, log: [] };
        pieceOps.set(flat(piece.id), pop);
        ops.push(pop);
      }
      if (pc.status) {
        pop.set.Status = select(pc.status); pop.restore.Status = select(pc.was.status);
        pop.log.push({ field: 'Status', from: pc.was.status, to: pc.status });
      }
      if (pc.postDate) {
        pop.set['Post Date'] = date(pc.postDate); pop.restore['Post Date'] = date(pc.was.postDate);
        pop.log.push({ field: 'Post Date', from: pc.was.postDate, to: pc.postDate });
      }
      if (pc.filmBy) {
        pop.set['Film By'] = date(pc.filmBy); pop.restore['Film By'] = date(pc.was.filmBy);
        pop.log.push({ field: 'Film By', from: pc.was.filmBy, to: pc.filmBy });
      }
      if (pc.note) {
        pop.set.Notes = text(withNote(piece.notes, pc.note)); pop.restore.Notes = text(piece.notes ?? null);
      }
    }
  }

  return {
    version: 1, id: meta.id, at: meta.at, by: meta.by, catchup: plan.catchup, state: 'running',
    ops, rows: rows.length, recordBefore: meta.record, recordAfter: recordOf(state.masters),
    slugs: [...clients].map((id) => state.slugs[id]).filter(Boolean),
  };
}

/* ── writing, with patience ───────────────────────────────────── */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One write to Notion that waits when it is told to.
 *
 * Notion allows about three requests a second and answers 429 with a
 * Retry-After when that is passed. That, and a 409 or a 5xx, are
 * worth trying again; anything else is a refusal and is not.
 */
export async function sendPatiently(
  method: 'POST' | 'PATCH', url: string, body: unknown, token: string, label: string,
): Promise<any | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, { method, headers: notionHeaders(token), body: JSON.stringify(body) });
      if (res.ok) return await res.json();
      const retry = res.status === 429 || res.status === 409 || res.status >= 500;
      if (!retry || attempt === 3) {
        console.error(`sync: ${label} failed`, res.status, await res.text());
        return null;
      }
      const after = Number(res.headers.get('Retry-After'));
      await sleep(Math.min(8000, Number.isFinite(after) && after > 0 ? after * 1000 : 600 * 2 ** attempt));
    } catch (err) {
      if (attempt === 3) { console.error(`sync: ${label} threw`, err); return null; }
      await sleep(600 * 2 ** attempt);
    }
  }
  return null;
}

const patchPage = (token: string, id: string, properties: Record<string, unknown>, label: string) =>
  sendPatiently('PATCH', `https://api.notion.com/v1/pages/${id}`, { properties }, token, label);
const archivePage = (token: string, id: string, label: string) =>
  sendPatiently('PATCH', `https://api.notion.com/v1/pages/${id}`, { archived: true }, token, label);
const createPage = (token: string, db: string, properties: Record<string, unknown>, label: string) =>
  sendPatiently('POST', 'https://api.notion.com/v1/pages', { parent: { database_id: db }, properties }, token, label);

export interface RunResult { done: number; total: number; failed: number; finished: boolean }

const tally = (job: SyncJob, undo: boolean): RunResult => {
  const done = job.ops.filter((o) => (undo ? o.undone || !o.done : o.done || o.failed)).length;
  return {
    done, total: job.ops.length, failed: job.ops.filter((o) => o.failed).length,
    finished: done === job.ops.length,
  };
};

/**
 * Run the next writes of a job, up to a budget, and save how far it
 * got. Called again and again by the browser until it says finished.
 *
 * Every write is an absolute value, so one that is repeated after a
 * lost answer changes nothing. A step that is added is saved to the
 * job the moment it exists, so a retry never makes it twice.
 */
export async function runJob(
  token: string, bucket: SyncBucket, job: SyncJob, budget: number,
  stepsOn: (clientId: string, momentId: string) => Promise<PieceStep[]>,
): Promise<RunResult> {
  let spent = 0;
  for (const op of job.ops) {
    if (op.done || op.failed) continue;
    if (spent >= budget) break;
    if (op.kind === 'patch') {
      const ok = await patchPage(token, op.id, op.set, `a ${op.target}`);
      spent++;
      if (ok) op.done = true; else op.failed = true;
      continue;
    }
    // An add: the step, then what it owes.
    if (!op.made) {
      const page = await createPage(token, CALENDAR_DB, op.properties, 'a step');
      spent++;
      if (!page) { op.failed = true; continue; }
      op.made = { step: String(page.id), pieces: [] };
      await putJson(bucket, jobKey(job.id), job);
      if (op.owes) {
        const made = shapeStep(page);
        const all = [...(await stepsOn(op.clientId, op.momentId)).filter((s) => flat(s.momentId) === flat(op.momentId)), made];
        const moment = { id: op.momentId, title: op.momentTitle, date: null, momentType: null };
        const links: Array<{ sessionId: string; pieceId: string; was: readonly string[] }> = [];
        for (const piece of piecesForStep(made, moment, all)) {
          const row = await createPage(token, CONTENT_DB, pieceProperties({ ...piece, stepId: made.id }, op.clientId), 'a piece');
          spent++;
          if (!row) continue;
          op.made.pieces.push(String(row.id));
          const session = sessionFeeding(made, all, piece.filmBy);
          if (session) links.push({ sessionId: session.id, pieceId: String(row.id), was: session.feeds ?? [] });
        }
        if (links.length) { await linkMade(token, links); spent += links.length; }
      }
    }
    op.done = true;
  }
  const out = tally(job, false);
  if (out.finished && job.state === 'running') { job.state = 'done'; job.finished = new Date().toISOString(); }
  await putJson(bucket, jobKey(job.id), job);
  return out;
}

/** Take a job back: what it changed is put back, what it made is
 *  archived. In batches, newest write first. */
export async function undoJob(
  token: string, bucket: SyncBucket, job: SyncJob, budget: number,
): Promise<RunResult> {
  job.state = 'undoing';
  let spent = 0;
  for (let i = job.ops.length - 1; i >= 0; i--) {
    const op = job.ops[i];
    if (!op.done || op.undone) continue;
    if (spent >= budget) break;
    if (op.kind === 'patch') {
      const ok = await patchPage(token, op.id, { ...op.restore, ...stamp }, `putting a ${op.target} back`);
      spent++;
      if (ok) op.undone = true; else break;
      continue;
    }
    let ok = true;
    for (const id of op.made?.pieces ?? []) { ok = !!(await archivePage(token, id, 'a piece the sync made')) && ok; spent++; }
    if (op.made?.step) { ok = !!(await archivePage(token, op.made.step, 'a step the sync made')) && ok; spent++; }
    if (ok) op.undone = true; else break;
  }
  const out = tally(job, true);
  if (out.finished) { job.state = 'undone'; job.undone = new Date().toISOString(); }
  await putJson(bucket, jobKey(job.id), job);
  return out;
}

export const readJob = (bucket: SyncBucket, id: string) => getJson<SyncJob>(bucket, jobKey(id));
export const saveJob = (bucket: SyncBucket, job: SyncJob) => putJson(bucket, jobKey(job.id), job);
export const readLast = (bucket: SyncBucket) => getJson<{ id: string }>(bucket, LAST_KEY);
export const saveLast = (bucket: SyncBucket, id: string) => putJson(bucket, LAST_KEY, { id });

/** The plan, from a state and a record. */
export function planFrom(state: SyncState, record: SyncRecord | null, today: string): SyncPlan {
  return planSync({ ...state, today, record: record ? record.masters : null });
}

/** What a finished job did, for the summary and the log. */
export function jobSummary(job: SyncJob) {
  return {
    id: job.id, at: job.at, by: job.by, state: job.state, catchup: job.catchup,
    rows: job.rows, writes: job.ops.length,
    done: job.ops.filter((o) => o.done).length,
    failed: job.ops.filter((o) => o.failed).map((o) => o.title),
    steps: job.ops.filter((o) => o.kind === 'patch' && o.target === 'step' && o.done).length,
    pieces: job.ops.filter((o) => o.kind === 'patch' && o.target === 'piece' && o.done).length,
    added: job.ops.filter((o) => o.kind === 'add' && o.done).length,
    finished: job.finished ?? null, undone: job.undone ?? null,
  };
}
