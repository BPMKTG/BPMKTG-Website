/* ──────────────────────────────────────────────────────────────
   Playbook sync: bringing a playbook edit to the campaigns that
   already have the playbook applied.

   A campaign step is a copy. This file decides, for every copy, what
   a change to the playbook means for it. It decides and nothing
   else: no Notion, no storage, no screen. The server reads the rows
   into these shapes, shows what planSync returns, and writes only
   the rows a person left ticked.

   Three things make the decision:

     the playbook now      the masters, with this client's Approved
                           overrides applied. An approved shift or
                           reword is the client's playbook, and is
                           never overwritten.
     the playbook as last  the record: the masters as they stood when
     synced                the last sync was applied or set aside.
     the copy              the campaign step as it stands.

   A field is brought in line when the playbook changed it and the
   copy still holds what the playbook said before. A copy that holds
   something else was edited by hand, and is kept and shown.

   Before there is a record (the catch-up), nothing can be told apart
   that way, so every difference is shown and nothing is ticked.
   ────────────────────────────────────────────────────────────── */

import { matchStep, type ApprovedReword } from './playbook-match';
import { handDated, matchMaster, normTitle, PAST_PLANNED, type UpStep } from './playbook-update';
import {
  addDaysIso, effectivePlaybook, isApplied, isRetiredPlaybook,
  type EffectiveStep, type MasterStep, type PlaybookOverride,
} from './playbooks';
import { isDeliverableFlow, piecesForStep, type PieceStep } from './pieces';
import { flowOwner, type StepFlow } from './portal';
import { countsToward } from './portal-content';

/* ── shapes ───────────────────────────────────────────────────── */

export interface SyncClient {
  id: string;
  name: string;
  typeId: string;
  /** The type as Notion's Client Type says it. Null for an artist,
   *  whose steps have never carried one. */
  typeNotion?: string | null;
  /** A type that is delivered to rather than posted for owes no
   *  pipeline rows. */
  deliveries: boolean;
}

export interface SyncStep extends UpStep { clientId: string }

export interface SyncMoment {
  id: string; clientId: string; title: string; date: string | null;
  momentType: string | null; hidden: boolean;
}

export interface SyncPiece {
  id: string; clientId: string; title: string; status: string | null;
  postDate: string | null; filmBy: string | null; postedBy: string | null;
  notes: string | null; campaign: readonly string[];
  /** Footage or an edit is already on it. */
  hasWork: boolean;
}

export interface SyncInput {
  today: string;
  clients: readonly SyncClient[];
  moments: readonly SyncMoment[];
  steps: readonly SyncStep[];
  pieces: readonly SyncPiece[];
  /** Every master, retired ones included. */
  masters: readonly MasterStep[];
  overrides: readonly PlaybookOverride[];
  /** The masters as last synced. Null before the catch-up. */
  record: readonly MasterStep[] | null;
}

/** will: the playbook changed it and the copy is untouched.
 *  kept: the copy was edited by hand, or left out before.
 *  flag: needs a decision.
 *  catchup: differs, before there is any record. */
export type SyncGroup = 'will' | 'kept' | 'flag' | 'catchup';

export type SyncKind = 'field' | 'date' | 'add' | 'skip';

export interface SyncChange { field: string; from: string | null; to: string | null }

export interface SyncPieceChange {
  id: string; title: string;
  status?: string; postDate?: string; filmBy?: string; note?: string;
  was: { status: string | null; postDate: string | null; filmBy: string | null };
}

export interface SyncRow {
  /** Stable for the same decision on the same row, run to run. */
  key: string;
  kind: SyncKind;
  group: SyncGroup;
  /** How it starts in the preview. */
  ticked: boolean;
  /** Listed for the record; there is nothing to tick. */
  locked?: boolean;
  clientId: string;
  momentId: string;
  /** Empty for a step that would be added. */
  stepId: string;
  title: string;
  /** What the preview names the change by: "Owner", "Date". */
  field: string;
  from: string | null;
  to: string | null;
  why: string;
  /** Written to the step when the row is applied. */
  changes: SyncChange[];
  /** A line added to the step's Notes. */
  note?: string;
  pieces: SyncPieceChange[];
  /** What it does to a month's deliverable count. */
  months: Array<{ ym: string; n: number }>;
  /** For an add: the playbook step to make it from. */
  add?: { masterId: string; date: string };
}

export interface SyncUntouched {
  clientId: string; momentId: string | null; stepId: string; title: string; reason: string;
}

export interface SyncPlan {
  /** True before the record exists. */
  catchup: boolean;
  rows: SyncRow[];
  untouched: SyncUntouched[];
  /** Deliverables per client per month as they stand. */
  months: Record<string, Record<string, number>>;
  /** Master steps that differ from the record. Empty in the catch-up. */
  changed: Array<{ id: string; playbook: string; title: string; what: string }>;
}

/* ── small things ─────────────────────────────────────────────── */

const flat = (id: unknown): string => String(id ?? '').replace(/-/g, '').toLowerCase();
const day = (iso: string | null | undefined): string => (iso ?? '').slice(0, 10);
const val = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim();
  return s === '' ? null : s;
};
const same = (a: unknown, b: unknown): boolean => val(a) === val(b);
const dayDiff = (a: string, b: string): number =>
  Math.round((Date.parse(`${day(b)}T00:00:00Z`) - Date.parse(`${day(a)}T00:00:00Z`)) / 86_400_000);

/** A title with a place to fill ("[city]", "artist") cannot be
 *  written onto a copy as it is. */
const hasPlaceholder = (t: string): boolean => /\[city\]/i.test(t) || /\bartist\b/.test(t);

/** Is this copy's title the playbook's, allowing a filled-in place? */
function titleIs(stepTitle: string, playbookTitle: string | null, playbook: string): boolean {
  if (!playbookTitle) return false;
  const hit = matchMaster({ title: stepTitle, playbook },
    [{ title: playbookTitle, playbook } as MasterStep]);
  if (!hit) return false;
  if (hit.by === 'title' || hit.by === 'placeholder') return true;
  // A listed wording that names the track, or one that is kept on
  // purpose, is this playbook step said this campaign's way. Only a
  // plain old wording is out of date.
  if (hit.by === 'alias') {
    const t = normTitle(stepTitle);
    return !(hit.alias?.was ?? []).some((w) => normTitle(w) === t);
  }
  return false;
}

/** The fields rule 3 covers, and Owner and Flow, as the copy and the
 *  playbook each hold them. `prop` is the Notion property written. */
const TEXT_FIELDS: ReadonlyArray<{
  label: string; prop: string;
  step: (s: SyncStep) => unknown; eff: (e: EffectiveStep) => unknown;
  /** Only on a step that delivers a piece. */
  delivers?: boolean;
}> = [
  { label: 'Brief', prop: 'Brief', step: (s) => s.brief, eff: (e) => e.brief },
  { label: 'Why It Matters', prop: 'Why It Matters', step: (s) => s.why, eff: (e) => e.why },
  { label: 'Where', prop: 'Where', step: (s) => s.where, eff: (e) => e.where },
  { label: 'Default Media', prop: 'Default Media', step: (s) => s.defaultMedia, eff: (e) => e.defaultMedia, delivers: true },
  { label: 'Pieces', prop: 'Pieces', step: (s) => s.pieces, eff: (e) => e.pieces, delivers: true },
  { label: 'Priority', prop: 'Priority', step: (s) => s.priority, eff: (e) => e.priority, delivers: true },
  { label: 'Phase', prop: 'Phase', step: (s) => s.phase, eff: (e) => e.phase },
];

/** The words for how the playbook itself changed, for the banner. */
function masterDiff(was: MasterStep | undefined, now: MasterStep | undefined): string | null {
  if (!was && now) return isRetiredPlaybook(now.playbook) ? null : 'added';
  if (was && !now) return isRetiredPlaybook(was.playbook) ? null : 'removed';
  if (!was || !now) return null;
  if (isRetiredPlaybook(now.playbook)) return isRetiredPlaybook(was.playbook) ? null : 'removed';
  if (isRetiredPlaybook(was.playbook)) return 'restored';
  const what: string[] = [];
  if (!same(was.flow, now.flow)) what.push('Flow');
  if (!same(was.owner, now.owner) && same(was.flow, now.flow)) what.push('Owner');
  if (was.offset !== now.offset) what.push('timing');
  if (!same(was.title, now.title)) what.push('Title');
  if (!same(was.brief, now.brief)) what.push('Brief');
  if (!same(was.why, now.why)) what.push('Why It Matters');
  if (!same(was.where, now.where)) what.push('Where');
  if (!same(was.defaultMedia, now.defaultMedia)) what.push('Default Media');
  if (!same(was.pieces, now.pieces)) what.push('Pieces');
  if (!same(was.priority, now.priority)) what.push('Priority');
  if (!same(was.phase, now.phase)) what.push('Phase');
  return what.length ? what.join(', ') : null;
}

/** What changed in the playbooks since the record. */
export function changedMasters(
  record: readonly MasterStep[], masters: readonly MasterStep[],
): SyncPlan['changed'] {
  const was = new Map(record.map((m) => [flat(m.id), m]));
  const now = new Map(masters.map((m) => [flat(m.id), m]));
  const out: SyncPlan['changed'] = [];
  for (const id of new Set([...was.keys(), ...now.keys()])) {
    const what = masterDiff(was.get(id), now.get(id));
    if (!what) continue;
    const m = (now.get(id) ?? was.get(id)) as MasterStep;
    const playbook = isRetiredPlaybook(m.playbook) ? (was.get(id)?.playbook ?? m.playbook) : m.playbook;
    out.push({ id: m.id, playbook, title: m.title, what });
  }
  return out.sort((a, b) => a.playbook.localeCompare(b.playbook) || a.title.localeCompare(b.title));
}

/** The record to keep once a sync is applied or set aside: the
 *  masters, trimmed to what a later sync compares. */
export function recordOf(masters: readonly MasterStep[]): MasterStep[] {
  return masters.map((m) => ({
    id: m.id, title: m.title, playbook: m.playbook, phase: m.phase, offset: m.offset,
    flow: m.flow, owner: m.owner, type: m.type, notes: null, where: m.where, why: m.why,
    momentId: null, priority: m.priority ?? null, defaultMedia: m.defaultMedia ?? null,
    pieces: m.pieces ?? null, brief: m.brief ?? null, asksNotes: !!m.asksNotes,
    ...(m.clientType ? { clientType: m.clientType } : {}),
  }));
}

/* ── the plan ─────────────────────────────────────────────────── */

export function planSync(input: SyncInput): SyncPlan {
  const { today, masters, overrides, record } = input;
  const catchup = record === null;
  const rows: SyncRow[] = [];
  const untouched: SyncUntouched[] = [];

  const clientOf = new Map(input.clients.map((c) => [flat(c.id), c]));
  const momentOf = new Map(input.moments.map((m) => [flat(m.id), m]));
  const masterOf = new Map(masters.map((m) => [flat(m.id), m]));
  const recordOfId = new Map((record ?? []).map((m) => [flat(m.id), m]));
  const piecesOf = new Map<string, SyncPiece[]>();
  for (const p of input.pieces) {
    for (const id of p.campaign) {
      const k = flat(id);
      if (!piecesOf.has(k)) piecesOf.set(k, []);
      piecesOf.get(k)!.push(p);
    }
  }

  // The playbook as each client gets it, now and as last synced.
  const effCache = new Map<string, Map<string, EffectiveStep>>();
  const effective = (from: readonly MasterStep[], tag: string, playbook: string, clientId: string) => {
    const k = `${tag}|${playbook}|${flat(clientId)}`;
    let got = effCache.get(k);
    if (!got) {
      got = new Map(effectivePlaybook(from, overrides, playbook, clientId)
        .filter((e) => e.masterId).map((e) => [flat(e.masterId), e]));
      effCache.set(k, got);
    }
    return got;
  };
  const rewordsOf = new Map<string, ApprovedReword[]>();
  for (const o of overrides) {
    if (!isApplied(o) || o.changeType !== 'Reword' || !o.masterStepId || !o.newTitle) continue;
    const k = flat(o.clientId);
    if (!rewordsOf.has(k)) rewordsOf.set(k, []);
    rewordsOf.get(k)!.push({ title: o.newTitle, masterId: o.masterStepId });
  }

  const monthOfPiece = (p: SyncPiece) => (countsToward(p) ? day(p.postDate).slice(0, 7) : null);

  /** Which master each step on a moment is a copy of, for the adds. */
  const copiesOn = new Map<string, Set<string>>();
  const playbooksOn = new Map<string, Set<string>>();

  for (const step of input.steps) {
    const client = clientOf.get(flat(step.clientId));
    if (!client) continue;
    const moment = step.momentId ? momentOf.get(flat(step.momentId)) : undefined;
    const leave = (reason: string) => untouched.push({
      clientId: client.id, momentId: step.momentId, stepId: step.id, title: step.title, reason,
    });

    if (step.handAdded) { leave('Added by hand'); continue; }

    // Whose copy it is. An id an override made ("add:…") is the
    // client's own step and has no playbook step behind it.
    if ((step.masterId ?? '').startsWith('add:')) { leave('Added by a client override'); continue; }
    const hit = matchStep(step, masters, rewordsOf.get(flat(client.id)) ?? []);
    const matched = hit.strength === 'id' || hit.strength === 'clean' || hit.strength === 'override';
    const master = matched ? hit.master : null;
    const goneId = hit.strength === 'id' && !hit.master ? flat(step.masterId) : null;

    if (moment && (master || goneId)) {
      const mk = flat(moment.id);
      if (!copiesOn.has(mk)) copiesOn.set(mk, new Set());
      copiesOn.get(mk)!.add(master ? flat(master.id) : (goneId as string));
    }
    if (moment && step.playbook) {
      const mk = flat(moment.id);
      if (!playbooksOn.has(mk)) playbooksOn.set(mk, new Set());
      playbooksOn.get(mk)!.add(step.playbook);
    }

    if (!master && !goneId) { leave('Not matched to a playbook step'); continue; }
    if (step.status !== 'Not Started') { leave(step.status ? `It is ${step.status}` : 'It has no status'); continue; }
    if (step.pending) { leave('Waiting for Blueprint to confirm it'); continue; }
    if (!moment) { leave('It is not on a moment'); continue; }
    if (!moment.date || day(moment.date) < today) { leave('Its moment has passed'); continue; }

    const base = {
      clientId: client.id, momentId: moment.id, stepId: step.id, title: step.title,
      pieces: [] as SyncPieceChange[], months: [] as Array<{ ym: string; n: number }>,
    };
    const mine = piecesOf.get(flat(step.id)) ?? [];

    /* removed from the playbook */
    const retiredNow = !master || isRetiredPlaybook(master.playbook);
    if (retiredNow) {
      const id = master ? flat(master.id) : (goneId as string);
      const was = recordOfId.get(id);
      const wasLive = !!was && !isRetiredPlaybook(was.playbook);
      const worked = mine.find((p) => PAST_PLANNED.includes(p.status ?? '') || p.hasWork);
      const note = `Removed from playbook ${today}`;
      const row: SyncRow = {
        ...base, key: `skip:${flat(step.id)}`, kind: 'skip', field: 'Removed from the playbook',
        from: step.status, to: 'Skipped', changes: [{ field: 'Status', from: step.status, to: 'Skipped' }],
        note, group: 'will', ticked: true, why: 'Its playbook step was removed.',
      };
      for (const p of mine) {
        if (p.status !== 'Planned') continue;
        row.pieces.push({ id: p.id, title: p.title, status: 'Skipped', note,
          was: { status: p.status, postDate: p.postDate, filmBy: p.filmBy } });
        const ym = monthOfPiece(p);
        if (ym) row.months.push({ ym, n: -1 });
      }
      if (worked) {
        row.group = 'flag'; row.ticked = false;
        row.why = `Its playbook step was removed, but “${worked.title}” already has work on it (${worked.status ?? 'footage or an edit'}). Kept unless you tick it.`;
      } else if (catchup) {
        row.group = 'catchup'; row.ticked = false;
        row.why = 'Its playbook step is retired.';
      } else if (!wasLive) {
        row.group = 'kept'; row.ticked = false;
        row.why = 'Its playbook step was already removed at the last sync, and this copy was kept then.';
      }
      rows.push(row);
      continue;
    }

    const playbook = master.playbook;
    const now = effective(masters, 'now', playbook, client.id).get(flat(master.id));
    if (!now) { leave('Not matched to a playbook step'); continue; }
    // Skipped for this client by an approved override: that is acted
    // on where overrides are applied, not here.
    if (now.skipped) { leave('Skipped for this client by an approved override'); continue; }
    const prev = record
      ? effective(record, 'was', recordOfId.get(flat(master.id))?.playbook ?? playbook, client.id).get(flat(master.id))
      : undefined;

    /** Where a difference goes. */
    const place = (cur: unknown, nowV: unknown, prevV: unknown, decide: boolean): { group: SyncGroup; ticked: boolean; why: string } => {
      if (catchup) return { group: 'catchup', ticked: false, why: 'Differs from the playbook as it is today.' };
      if (!prev) return { group: 'kept', ticked: false, why: 'This playbook step has no last-synced copy to compare with.' };
      const changed = !same(prevV, nowV);
      if (changed && same(cur, prevV)) return { group: 'will', ticked: true, why: 'The playbook changed, and this copy still held the old value.' };
      if (changed) {
        return decide
          ? { group: 'flag', ticked: false, why: `The playbook changed, but this copy was already set by hand (the playbook said ${val(prevV) ?? 'nothing'}).` }
          : { group: 'kept', ticked: false, why: `Edited by hand: the playbook said ${short(val(prevV)) ?? 'nothing'} before.` };
      }
      return { group: 'kept', ticked: false, why: 'Differs from the playbook and was left that way before.' };
    };

    /* Owner and Flow */
    if (!same(step.flow, now.flow) && now.flow) {
      const owner = flowOwner(now.flow as StepFlow) ?? now.owner;
      const changes: SyncChange[] = [{ field: 'Flow', from: step.flow, to: now.flow }];
      if (!same(step.owner, owner)) changes.push({ field: 'Owner', from: step.owner ?? null, to: owner });
      const p = place(step.flow, now.flow, prev?.flow, true);
      const extra = isDeliverableFlow(now.flow) !== isDeliverableFlow(step.flow)
        ? ' Its pipeline row is not made or removed here.' : '';
      rows.push({ ...base, key: `${flat(step.id)}:flow`, kind: 'field', field: 'Flow',
        from: step.flow, to: now.flow, changes, ...p, why: p.why + extra });
    } else if (!same(step.owner, now.owner) && now.owner) {
      const p = place(step.owner, now.owner, prev?.owner, true);
      rows.push({ ...base, key: `${flat(step.id)}:owner`, kind: 'field', field: 'Owner',
        from: step.owner ?? null, to: now.owner,
        changes: [{ field: 'Owner', from: step.owner ?? null, to: now.owner }], ...p });
    }

    /* title */
    if (!titleIs(step.title, now.title, playbook)) {
      const p = place(
        prev && titleIs(step.title, prev.title, playbook) ? prev.title : step.title,
        now.title, prev?.title, false);
      const row: SyncRow = { ...base, key: `${flat(step.id)}:title`, kind: 'field', field: 'Title',
        from: step.title, to: now.title, changes: [{ field: 'Item', from: step.title, to: now.title }], ...p };
      if (hasPlaceholder(now.title)) {
        row.locked = true; row.ticked = false; if (row.group === 'will') row.group = 'kept';
        row.why = 'The playbook title has a name to fill in, so it is not written from here.';
      }
      rows.push(row);
    }

    /* the other fields */
    const delivers = isDeliverableFlow(now.flow);
    for (const f of TEXT_FIELDS) {
      if (f.delivers && !delivers) continue;
      const cur = f.step(step);
      const to = f.eff(now);
      if (same(cur, to)) continue;
      // Pieces left blank means one.
      if (f.label === 'Pieces' && (Number(cur ?? 1) === Number(to ?? 1))) continue;
      // Before there is a record, an empty playbook field is never a
      // reason to offer clearing what a copy holds.
      if (catchup && val(to) === null) continue;
      const p = place(cur, to, prev ? f.eff(prev) : undefined, false);
      rows.push({ ...base, key: `${flat(step.id)}:${f.prop}`, kind: 'field', field: f.label,
        from: val(cur), to: val(to), changes: [{ field: f.prop, from: val(cur), to: val(to) }], ...p });
    }

    /* timing */
    const target = now.offset !== null ? addDaysIso(day(moment.date), now.offset) : null;
    const pastTarget = !!target && target < today;
    if (target && day(step.date) !== target && !(pastTarget && day(step.date) === today)) {
      const hand = handDated(step, moment.date);
      const past = pastTarget;
      const to = past ? today : target;
      let p: { group: SyncGroup; ticked: boolean; why: string };
      if (catchup) {
        p = { group: 'catchup', ticked: false,
          why: hand ? `Moved by hand (${hand}).` : 'On the date the playbook used to give it.' };
      } else if (prev && prev.offset !== now.offset && !hand && step.offset === prev.offset) {
        p = { group: 'will', ticked: true, why: 'The playbook timing changed, and this copy was still on its playbook date.' };
      } else if (prev && prev.offset !== now.offset) {
        p = { group: 'kept', ticked: false, why: `Moved by hand (${hand ?? 'it is not on the date the playbook gave it'}), so it stays.` };
      } else {
        p = { group: 'kept', ticked: false, why: hand ? `Moved by hand (${hand}).` : 'Not on its playbook date, and left that way before.' };
      }
      if (past) {
        p = { group: p.group === 'will' ? 'flag' : p.group, ticked: false,
          why: `${p.why} The playbook date, ${target}, has passed: tick to set it to today, or leave it.` };
      }
      const row: SyncRow = { ...base, key: `${flat(step.id)}:date`, kind: 'date', field: 'Date',
        from: day(step.date) || null, to,
        changes: [
          { field: 'Date', from: day(step.date) || null, to },
          ...(step.offset !== now.offset
            ? [{ field: 'Offset (days)', from: step.offset === null ? null : String(step.offset), to: String(now.offset) }] : []),
        ], ...p, pieces: [], months: [] };
      // Its Planned pieces move by the same number of days.
      const by = step.date ? dayDiff(step.date, to) : 0;
      for (const piece of mine) {
        if (piece.status !== 'Planned' || !piece.postDate || !by) continue;
        const next = addDaysIso(day(piece.postDate), by);
        if (!next) continue;
        row.pieces.push({ id: piece.id, title: piece.title, postDate: next,
          was: { status: piece.status, postDate: piece.postDate, filmBy: piece.filmBy } });
        if (countsToward(piece) && day(piece.postDate).slice(0, 7) !== next.slice(0, 7)) {
          row.months.push({ ym: day(piece.postDate).slice(0, 7), n: -1 }, { ym: next.slice(0, 7), n: 1 });
        }
      }
      // A film session takes the Film By of the pieces it feeds, the
      // way the link already does when a session is dragged.
      for (const id of step.feeds ?? []) {
        const fed = input.pieces.find((x) => flat(x.id) === flat(id));
        if (!fed || fed.status === 'Skipped' || day(fed.filmBy) === to) continue;
        const at = row.pieces.find((x) => flat(x.id) === flat(fed.id));
        if (at) at.filmBy = to;
        else row.pieces.push({ id: fed.id, title: fed.title, filmBy: to,
          was: { status: fed.status, postDate: fed.postDate, filmBy: fed.filmBy } });
      }
      rows.push(row);
    }
  }

  /* steps added to a playbook since the record */
  if (record) {
    for (const master of masters) {
      if (isRetiredPlaybook(master.playbook) || recordOfId.has(flat(master.id))) continue;
      for (const moment of input.moments) {
        const client = clientOf.get(flat(moment.clientId));
        if (!client || (master.clientType ?? 'artist') !== client.typeId) continue;
        if (!moment.date || day(moment.date) < today) continue;
        const mk = flat(moment.id);
        if (!playbooksOn.get(mk)?.has(master.playbook)) continue;
        if (copiesOn.get(mk)?.has(flat(master.id))) continue;
        const eff = effective(masters, 'now', master.playbook, client.id).get(flat(master.id));
        if (!eff || eff.skipped || eff.offset === null) continue;
        const date = addDaysIso(day(moment.date), eff.offset);
        if (!date) continue;
        const row: SyncRow = {
          key: `add:${mk}:${flat(master.id)}`, kind: 'add', group: 'will', ticked: true,
          clientId: client.id, momentId: moment.id, stepId: '', title: eff.title,
          field: 'Added to the playbook', from: null, to: date,
          why: `New in ${master.playbook}.`, changes: [], pieces: [], months: [],
          add: { masterId: master.id, date },
        };
        if (date < today) {
          row.group = 'flag'; row.ticked = false; row.locked = true;
          row.why = `New in ${master.playbook}, but its date here, ${date}, has passed. Not added.`;
        } else if (isDeliverableFlow(eff.flow) && !client.deliveries) {
          const as: PieceStep = {
            id: 'new', title: eff.title, playbook: eff.playbook, phase: eff.phase, flow: eff.flow,
            status: 'Not Started', date, momentId: moment.id, priority: eff.priority,
            defaultMedia: eff.defaultMedia, pieces: eff.pieces,
          };
          const n = piecesForStep(as, moment, []).length;
          if (n) row.months.push({ ym: date.slice(0, 7), n });
        }
        rows.push(row);
      }
    }
  }

  /* the months as they stand */
  const months: SyncPlan['months'] = {};
  for (const p of input.pieces) {
    const ym = monthOfPiece(p);
    if (!ym) continue;
    const c = flat(p.clientId);
    months[c] = months[c] ?? {};
    months[c][ym] = (months[c][ym] ?? 0) + 1;
  }

  return { catchup, rows, untouched, months, changed: record ? changedMasters(record, masters) : [] };
}

function short(v: string | null): string | null {
  if (v === null) return null;
  const one = v.replace(/\s+/g, ' ');
  return one.length > 60 ? `“${one.slice(0, 57)}…”` : `“${one}”`;
}

/** The months a set of ticked rows leaves, beside how they stand. */
export function monthsAfter(
  plan: Pick<SyncPlan, 'rows' | 'months'>, ticked: ReadonlySet<string>,
): Array<{ clientId: string; ym: string; before: number; after: number }> {
  const delta = new Map<string, number>();
  for (const r of plan.rows) {
    if (!ticked.has(r.key) || r.locked) continue;
    for (const m of r.months) {
      const k = `${flat(r.clientId)}|${m.ym}`;
      delta.set(k, (delta.get(k) ?? 0) + m.n);
    }
  }
  const out: Array<{ clientId: string; ym: string; before: number; after: number }> = [];
  for (const [k, n] of delta) {
    if (!n) continue;
    const [clientId, ym] = k.split('|');
    const before = plan.months[clientId]?.[ym] ?? 0;
    out.push({ clientId, ym, before, after: before + n });
  }
  return out.sort((a, b) => a.clientId.localeCompare(b.clientId) || a.ym.localeCompare(b.ym));
}
