/* ─────────────────────────────────────────────────────────────────
   A dry run of the Vault's reading of Drive.

   Reads a client's folders the way the NEW rules would (VAULT_RULES
   2: undated folders name a moment, folder shortcuts are followed,
   Footage Drop is looked for one folder further down), and says what
   the Vault would show against what it shows now.

   It changes nothing a client or HQ can see. Drive is only read. The
   Vault's own tables are only read. What it finds goes on a scratch
   pad of its own (vault_dry), emptied at the start of each run.

   One request cannot read a big Drive, so it goes in steps: each
   answer carries where it has got to, and the page that asked sends
   that back for the next step. Only one of us can ask.
   ───────────────────────────────────────────────────────────────── */

import { ROOT_LABEL, type VaultRoot } from '../data/vault';
import type { ClientRecord } from './portal-notion';
import { clientKey, dryClear, dryCompare, dryPut, showRenames, vaultDb, type DryRow, type VaultDbEnv } from './vault-db';
import {
  MAX_FOLDERS, PARENTS_PER_ASK, findSourceFolders, google, listPage, lookAtFolder, type Meter, type WalkedFile,
} from './vault-drive';
import { factsFor } from './vault-sync';
import type { DriveEnv } from './vault-drive';

const STEP_MS = 8000;
const STEP_CALLS = 400;
const ID = /^[A-Za-z0-9_-]{10,}$/;

interface DryRoot { root: VaultRoot; id: string; name: string; files: number }

export interface DryState {
  roots: DryRoot[];
  queue: Array<{ id: string; root: number; folders: string[] }>;
  at: { ids: Array<{ id: string; folders: string[] }>; root: number; token: string | null } | null;
  folders: number;
  linked: string[];
  files: number;
  shortcuts: number;
  followed: number;
  /** Folders that could not be read, in words. */
  notes: string[];
}

export type DryAnswer =
  | { ok: true; done: false; state: DryState; progress: { files: number; folders: number; left: number } }
  | { ok: true; done: true; roots: Array<{ name: string; files: number }>; notes: string[]; shortcuts: number; followed: number; report: Record<string, unknown> }
  | { ok: false; note: string };

/** A state the page sent back, held to the shape it left in. Only
 *  one of us can send one, and all it can make us do is read Drive. */
function readState(v: unknown): DryState | null {
  const s = v as DryState | null;
  if (!s || typeof s !== 'object' || !Array.isArray(s.roots) || !Array.isArray(s.queue)) return null;
  const okId = (x: unknown): boolean => typeof x === 'string' && ID.test(x);
  const okNames = (x: unknown): boolean => Array.isArray(x) && x.length < 60 && x.every((n) => typeof n === 'string');
  if (!s.roots.every((r) => okId(r?.id) && ['drop', 'finished', 'archive'].includes(r?.root))) return null;
  if (!s.queue.every((q) => okId(q?.id) && Number.isInteger(q?.root) && !!s.roots[q.root] && okNames(q?.folders))) return null;
  if (s.at && !(Array.isArray(s.at.ids) && s.at.ids.every((q) => okId(q?.id) && okNames(q?.folders)) && !!s.roots[s.at.root])) return null;
  return {
    ...s, linked: Array.isArray(s.linked) ? s.linked.filter(okId) : [], notes: Array.isArray(s.notes) ? s.notes.map(String).slice(0, 40) : [],
    folders: Number(s.folders) || 0, files: Number(s.files) || 0, shortcuts: Number(s.shortcuts) || 0, followed: Number(s.followed) || 0,
  };
}

export async function dryStep(env: VaultDbEnv & DriveEnv, record: ClientRecord, sent: unknown): Promise<DryAnswer> {
  const started = Date.now();
  const db = await vaultDb(env);
  if (!db) return { ok: false, note: 'The Vault database is not bound (VAULT_DB).' };
  const g = await google(env, started);
  if (!g.ok) return { ok: false, note: g.note };
  const client = clientKey(record.pageId);
  const meter: Meter = { calls: 0 };
  const spent = (): boolean => meter.calls >= STEP_CALLS || Date.now() - started >= STEP_MS;

  let state = sent ? readState(sent) : null;
  if (sent && !state) return { ok: false, note: 'That is not a step of this dry run. Start it again.' };

  if (!state) {
    await dryClear(db, client);
    const roots: DryRoot[] = [];
    const notes: string[] = [];
    const found = await findSourceFolders(g.token, record.client.driveFolder, meter, true);
    if (!record.client.driveFolder) notes.push('No Drive Folder on this client.');
    else if (!found.look) notes.push('The Drive Folder link is not a folder link.');
    else if (!found.look.ok) notes.push(`Drive Folder: ${found.look.why === 'error' ? found.look.note : found.look.why.replace('_', ' ')}.`);
    else {
      if (found.drop) roots.push({ root: 'drop', id: found.drop.id, name: found.drop.name, files: 0 });
      else notes.push(`No folder called ${ROOT_LABEL.drop} inside the Drive Folder, or one folder down.`);
      if (found.finished) roots.push({ root: 'finished', id: found.finished.id, name: found.finished.name, files: 0 });
      else notes.push(`No folder called ${ROOT_LABEL.finished} inside the Drive Folder, or one folder down.`);
    }
    for (const a of record.archiveFolders) {
      const look = await lookAtFolder(g.token, a.id, meter);
      if (!look.ok) { notes.push(`Archive folder ${a.link}: ${look.why === 'error' ? look.note : look.why.replace('_', ' ')}.`); continue; }
      if (!roots.some((r) => r.id === look.folder.id)) roots.push({ root: 'archive', id: look.folder.id, name: look.folder.name, files: 0 });
    }
    state = {
      roots, queue: roots.map((r, i) => ({ id: r.id, root: i, folders: [] })), at: null,
      folders: roots.length, linked: [], files: 0, shortcuts: 0, followed: 0, notes,
    };
  }

  const renames = await showRenames(db, client);
  while ((state.at || state.queue.length) && !spent()) {
    if (!state.at) {
      const root = state.queue[0].root;
      const ids: Array<{ id: string; folders: string[] }> = [];
      const rest: DryState['queue'] = [];
      for (const q of state.queue) {
        if (q.root === root && ids.length < PARENTS_PER_ASK) ids.push({ id: q.id, folders: q.folders });
        else rest.push(q);
      }
      state.queue = rest;
      state.at = { ids, root, token: null };
    }
    const at = state.at;
    const root = state.roots[at.root];
    const page = await listPage(g.token, at.ids.map((x) => x.id), at.token, meter);
    if (!page.ok) return { ok: false, note: `${root.name}: ${page.note}` };
    const pathOf = new Map(at.ids.map((x) => [x.id, x.folders]));
    const rows: DryRow[] = [];
    for (const item of page.items) {
      const above = (item.parent && pathOf.get(item.parent)) || [];
      if (item.mimeType === 'application/vnd.google-apps.folder') {
        if (state.folders >= MAX_FOLDERS) return { ok: false, note: `More than ${MAX_FOLDERS} folders.` };
        state.queue.push({ id: item.id, root: at.root, folders: [...above, item.name] });
        state.folders += 1;
        continue;
      }
      const f = await factsFor(client, root, { ...item, folders: above } as WalkedFile, 2, renames);
      rows.push({ driveId: f.driveId, show: f.show, needsShow: f.needsShow, kind: f.kind, rootId: f.rootId, path: f.path });
    }
    await dryPut(db, client, rows);
    state.files += rows.length;
    root.files += rows.length;
    state.shortcuts += page.shortcuts;
    for (const link of page.links) {
      if (state.linked.includes(link.target) || state.roots.some((r) => r.id === link.target)) continue;
      state.linked.push(link.target);
      const where = [root.name, ...((link.parent && pathOf.get(link.parent)) || []), link.name].join(' / ');
      // A shortcut is only worth following where the folder it points
      // at is shared with the Vault. Said either way.
      const look = await lookAtFolder(g.token, link.target, meter);
      if (!look.ok) { if (state.notes.length < 40) state.notes.push(`Shortcut ${where}: the folder it points at is ${look.why === 'error' ? 'not readable' : look.why.replace('_', ' ')}.`); continue; }
      if (state.folders >= MAX_FOLDERS) return { ok: false, note: `More than ${MAX_FOLDERS} folders.` };
      state.queue.push({ id: link.target, root: at.root, folders: [...((link.parent && pathOf.get(link.parent)) || []), link.name] });
      state.folders += 1;
      state.followed += 1;
    }
    state.at = page.next ? { ...at, token: page.next } : null;
  }

  if (state.at || state.queue.length) {
    return { ok: true, done: false, state, progress: { files: state.files, folders: state.folders, left: state.queue.length + (state.at ? state.at.ids.length : 0) } };
  }
  const report = await dryCompare(db, client, state.roots.map((r) => r.id));
  return {
    ok: true, done: true, roots: state.roots.map((r) => ({ name: r.root === 'archive' ? r.name : ROOT_LABEL[r.root], files: r.files })),
    notes: state.notes, shortcuts: state.shortcuts, followed: state.followed, report,
  };
}
