/* ──────────────────────────────────────────────────────────────
   HQ: playbook edits, brought to the campaigns already running.

   Two things are drawn here. The banner on the Playbooks tab, which
   says when the playbooks have changed since campaigns were last
   brought in line, and the Review it opens.

   The Review is a preview first, always. Every row is made by the
   server from Notion; this file draws them, keeps which are ticked,
   and sends back only the keys of the ticked ones. Nothing changes
   until "Apply" is pressed. The writes then run a batch at a time,
   each batch one request, so a closed tab or a dropped connection
   loses nothing: the job is saved, and "Resume" carries on.
   ────────────────────────────────────────────────────────────── */

import { monthLabel, shortDay } from '../data/portal-content';
import { monthsAfter, type SyncPlan, type SyncRow, type SyncUntouched } from '../data/playbook-sync';
import { clear, el, tourSlot } from './portal-dom';
import { openSheet, sheetSubmit } from './portal-sheet';

export interface Answer { ok: boolean; status: number; json: Record<string, any> | null }
export type Send = (method: 'GET' | 'POST' | 'PATCH', url: string, body?: unknown) => Promise<Answer>;

export interface SyncHost {
  send: Send;
  toast: (text: string, bad?: boolean) => void;
  /** Rows were written: HQ's own data is stale. */
  changed: () => void | Promise<void>;
  /** The per-client update this replaces, for its undo history. */
  openOld?: (client: { pageId: string; name: string }) => void;
}

interface JobSum {
  id: string; at: string; state: 'running' | 'done' | 'undoing' | 'undone'; catchup: boolean;
  rows: number; writes: number; done: number; failed: string[]; steps: number; pieces: number; added: number;
}
interface Preview extends SyncPlan {
  today: string;
  clients: Array<{ id: string; name: string }>;
  moments: Array<{ id: string; clientId: string; title: string; date: string | null }>;
  last: JobSum | null;
}

const URL = '/portal/hq/playbooks/sync';
const flat = (id: unknown) => String(id ?? '').replace(/-/g, '').toLowerCase();
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const when = (iso: string) => `${iso.slice(0, 16).replace('T', ' ')} UTC`;
const isDay = (v: string | null) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
const say = (v: string | null) => (v === null || v === '' ? 'nothing' : isDay(v) ? shortDay(v) : v);

/** The catch-up's groups, in the order they are read. */
const FIELD_GROUPS: Array<[string, (r: SyncRow) => boolean]> = [
  ['Owner', (r) => r.field === 'Owner'],
  ['Flow', (r) => r.field === 'Flow'],
  ['Date', (r) => r.kind === 'date'],
  ['Title', (r) => r.field === 'Title'],
  ['Brief', (r) => r.field === 'Brief'],
  ['Other text', (r) => r.kind === 'field' && !['Owner', 'Flow', 'Title', 'Brief'].includes(r.field)],
  ['Active copies of retired steps', (r) => r.kind === 'skip'],
];
const GROUP_LABEL: Record<string, string> = {
  will: 'Will update', kept: 'Kept because edited by hand', flag: 'Flagged for your decision',
};

/* ── the banner ───────────────────────────────────────────────── */

export function syncBanner(host: SyncHost, clients: () => Array<{ pageId: string; name: string }>): HTMLElement {
  const box = el('section', 'pt-sync-banner');
  box.dataset.syncBanner = '1';
  box.dataset.tour = 'hq.playbooks.review';
  box.hidden = true;
  void (async () => {
    const res = await host.send('POST', URL, { action: 'status' });
    if (!res.ok || !res.json?.ok) return;
    const j = res.json;
    const changed = (j.changed ?? []) as SyncPlan['changed'];
    const last = j.last as JobSum | null;
    const unfinished = last && (last.state === 'running' || last.state === 'undoing');
    if (!j.catchup && !changed.length && !unfinished) return;
    const text = el('div', 'pt-sync-banner-text');
    if (unfinished) {
      text.appendChild(el('strong', undefined, last!.state === 'running' ? 'A sync did not finish' : 'An undo did not finish'));
      text.appendChild(el('span', undefined, `${last!.done} of ${plural(last!.writes, 'write')} done. Open the Review to carry on.`));
    } else if (j.catchup) {
      text.appendChild(el('strong', undefined, 'Catch-up review'));
      text.appendChild(el('span', undefined, 'Campaigns have not been checked against the playbooks yet. Review once, and changes are tracked from then on.'));
    } else {
      text.appendChild(el('strong', undefined, 'Changes not yet in active campaigns'));
      const names = changed.slice(0, 3).map((c) => `${c.title} (${c.what})`).join(' · ');
      text.appendChild(el('span', undefined, `${plural(changed.length, 'playbook step')} changed since ${when(String(j.record?.at ?? ''))}: ${names}${changed.length > 3 ? ' …' : ''}`));
    }
    text.querySelector('strong')?.appendChild(tourSlot('hq.playbooks.review'));
    const go = el('button', 'pt-btn pt-btn-primary', 'Review') as HTMLButtonElement;
    go.type = 'button';
    go.dataset.syncReview = '1';
    go.addEventListener('click', () => openSyncReview(host, clients(), ''));
    box.append(text, go);
    box.hidden = false;
  })();
  return box;
}

/* ── the review ───────────────────────────────────────────────── */

export function openSyncReview(
  host: SyncHost, clients: Array<{ pageId: string; name: string }>, clientId: string,
): void {
  openSheet('Review campaigns against the playbooks', (form, close) => {
    const sheet = form.closest<HTMLElement>('[data-sheet]');
    if (sheet) sheet.dataset.wide = 'true';
    const body = el('div', 'pt-up pt-sync');
    form.appendChild(body);
    const go = sheetSubmit(form, 'Apply to active campaigns');
    go.disabled = true;
    const future = el('button', 'pt-btn') as HTMLButtonElement;
    future.type = 'button';
    future.dataset.syncFuture = '1';
    const cancel = el('button', 'pt-btn', 'Close') as HTMLButtonElement;
    cancel.type = 'button';
    cancel.addEventListener('click', close);
    future.dataset.tour = 'hq.sync.future';
    go.parentElement?.prepend(cancel, future, tourSlot('hq.sync.future'));

    let plan: Preview | null = null;
    let ticked = new Set<string>();
    let only = clientId;
    let busy = false;
    const open = new Set<string>();

    const nameOf = (id: string) => plan?.clients.find((c) => flat(c.id) === flat(id))?.name ?? 'Client';
    const momentOf = (id: string | null) => plan?.moments.find((m) => flat(m.id) === flat(id));
    const shown = <T extends { clientId: string }>(rows: T[]) => (only ? rows.filter((r) => flat(r.clientId) === flat(only)) : rows);
    const can = (r: SyncRow) => !r.locked;

    async function load() {
      busy = true; go.disabled = true; future.disabled = true;
      clear(body);
      body.appendChild(el('p', 'pt-sheet-note', 'Reading every campaign and the playbooks…'));
      const res = await host.send('POST', URL, { action: 'preview' });
      busy = false;
      if (!res.ok || !res.json?.ok) {
        clear(body);
        body.appendChild(el('p', 'pt-pb-warn', res.json?.error === 'no_storage'
          ? 'The storage bucket is not bound here, so a sync could not be undone. Nothing can be written from this screen.'
          : 'Could not work that out. Try again in a moment.'));
        return;
      }
      plan = res.json as unknown as Preview;
      ticked = new Set(plan.rows.filter((r) => r.ticked && can(r)).map((r) => r.key));
      draw();
    }

    function tickBox(rows: SyncRow[], label: string): HTMLElement {
      const able = rows.filter(can);
      const wrap = el('label', 'pt-up-hand');
      const box = el('input') as HTMLInputElement;
      box.type = 'checkbox';
      const n = able.filter((r) => ticked.has(r.key)).length;
      box.checked = !!able.length && n === able.length;
      box.indeterminate = n > 0 && n < able.length;
      box.disabled = !able.length || busy;
      box.addEventListener('change', () => {
        for (const r of able) { if (box.checked) ticked.add(r.key); else ticked.delete(r.key); }
        draw();
      });
      wrap.append(box, el('span', undefined, label));
      return wrap;
    }

    function rowEl(r: SyncRow, where: string): HTMLElement {
      const li = el('li', 'pt-sync-row');
      li.dataset.syncRow = r.key;
      li.dataset.group = r.group;
      const box = el('input') as HTMLInputElement;
      box.type = 'checkbox';
      box.checked = ticked.has(r.key);
      box.disabled = !can(r) || busy;
      box.setAttribute('aria-label', `${r.field}: ${r.title}`);
      box.addEventListener('change', () => { if (box.checked) ticked.add(r.key); else ticked.delete(r.key); draw(); });
      const main = el('div', 'pt-sync-main');
      main.appendChild(el('div', 'pt-trim-title', r.title));
      if (where) main.appendChild(el('div', 'pt-sync-where', where));
      const long = (r.from ?? '').length + (r.to ?? '').length > 150;
      const what = r.kind === 'add' ? `Add on ${say(r.to)}`
        : r.kind === 'skip' ? 'Skip it, with a note that it was removed from the playbook'
        : `${r.field}: ${long ? 'text differs' : `${say(r.from)} → ${say(r.to)}`}`;
      main.appendChild(el('div', 'pt-sync-what', what));
      if (long) {
        const d = el('details', 'pt-sync-text');
        d.appendChild(el('summary', undefined, 'Read both'));
        d.append(el('p', undefined, `Now: ${r.from ?? ''}`), el('p', undefined, `Playbook: ${r.to ?? ''}`));
        main.appendChild(d);
      }
      for (const p of r.pieces) {
        main.appendChild(el('div', 'pt-sync-piece', `Piece “${p.title}”: ${[
          p.status ? `status ${say(p.was.status)} → ${p.status}` : '',
          p.postDate ? `posts ${say(p.was.postDate)} → ${say(p.postDate)}` : '',
          p.filmBy ? `film by ${say(p.was.filmBy)} → ${say(p.filmBy)}` : '',
        ].filter(Boolean).join(', ')}`));
      }
      main.appendChild(el('div', 'pt-up-flag', r.why));
      li.append(box, main);
      return li;
    }

    function section(key: string, title: string, rows: SyncRow[], where: (r: SyncRow) => string, startOpen: boolean): HTMLElement {
      const sec = el('div', 'pt-up-moment');
      sec.dataset.syncGroup = key;
      const head = el('div', 'pt-up-mhead');
      const toggle = el('button', 'pt-up-mtoggle') as HTMLButtonElement;
      toggle.type = 'button';
      const isOpen = open.has(key) !== startOpen ? !open.has(`x${key}`) && (open.has(key) || startOpen) : startOpen;
      toggle.setAttribute('aria-expanded', String(isOpen));
      toggle.append(el('strong', undefined, title),
        el('span', 'pt-up-tally', `${plural(rows.length, 'row')} · ${rows.filter((r) => ticked.has(r.key)).length} ticked`));
      toggle.addEventListener('click', () => {
        if (isOpen) { open.delete(key); open.add(`x${key}`); } else { open.add(key); open.delete(`x${key}`); }
        draw();
      });
      head.append(toggle, tickBox(rows, 'All'));
      sec.appendChild(head);
      if (isOpen) {
        const ul = el('ul', 'pt-up-rows');
        for (const r of rows) ul.appendChild(rowEl(r, where(r)));
        sec.appendChild(ul);
      }
      return sec;
    }

    function monthsEl(): HTMLElement | null {
      if (!plan) return null;
      const months = shown(monthsAfter(plan, ticked));
      if (!months.length) return null;
      const wrap = el('div', 'pt-up-months');
      const table = el('table', 'pt-up-table');
      const head = el('tr');
      for (const h of ['Client', 'Month', 'Deliverables now', 'After']) head.appendChild(el('th', undefined, h));
      table.appendChild(head);
      for (const m of months) {
        const tr = el('tr');
        tr.dataset.month = m.ym;
        tr.append(el('td', undefined, nameOf(m.clientId)), el('td', undefined, monthLabel(m.ym)), el('td', 'pt-num', String(m.before)));
        const after = el('td', 'pt-num pt-up-after', m.after > 25 ? `${m.after} · over 25` : String(m.after));
        if (m.after > 25) after.dataset.over = 'true';
        tr.appendChild(after);
        table.appendChild(tr);
      }
      wrap.appendChild(table);
      return wrap;
    }

    function untouchedEl(rows: SyncUntouched[]): HTMLElement {
      const d = el('details', 'pt-sync-untouched');
      const by = new Map<string, number>();
      for (const u of rows) by.set(u.reason, (by.get(u.reason) ?? 0) + 1);
      d.appendChild(el('summary', undefined, `Not touched: ${plural(rows.length, 'step')}`));
      d.appendChild(el('p', 'pt-sheet-note', [...by].map(([k, n]) => `${n} ${k.charAt(0).toLowerCase()}${k.slice(1)}`).join(' · ')));
      const ul = el('ul', 'pt-sync-list');
      for (const u of rows.slice(0, 400)) {
        ul.appendChild(el('li', undefined, `${nameOf(u.clientId)} · ${momentOf(u.momentId)?.title ?? 'No moment'} · ${u.title} — ${u.reason}`.replace(' — ', ': ')));
      }
      d.appendChild(ul);
      return d;
    }

    function lastEl(last: JobSum): HTMLElement {
      const bar = el('p', 'pt-up-last');
      const unfinished = last.state === 'running' || last.state === 'undoing';
      bar.appendChild(el('span', undefined, unfinished
        ? `A ${last.state === 'running' ? 'sync' : 'undo'} from ${when(last.at)} stopped at ${last.done} of ${plural(last.writes, 'write')}. `
        : `Last sync: ${when(last.at)}, ${plural(last.steps, 'step')}, ${plural(last.pieces, 'piece')}, ${last.added} added${last.state === 'undone' ? ' (undone)' : ''}. `));
      const btn = (label: string, key: string, fn: (b: HTMLButtonElement) => void) => {
        const b = el('button', 'pt-count-quiet', label) as HTMLButtonElement;
        b.type = 'button';
        b.dataset[key] = '1';
        b.disabled = busy;
        b.addEventListener('click', () => fn(b));
        bar.append(b, document.createTextNode(' '));
        if (key === 'syncUndo') { b.dataset.tour = 'hq.sync.undo'; bar.append(tourSlot('hq.sync.undo'), document.createTextNode(' ')); }
      };
      if (last.state === 'running') btn('Resume', 'syncResume', () => { void run('run', last); });
      if (last.state === 'done' || last.state === 'undoing') btn(last.state === 'undoing' ? 'Resume the undo' : 'Undo last sync', 'syncUndo', () => { void run('undo', last); });
      btn('Every row it changed', 'syncLog', () => { void showLog(last.id); });
      return bar;
    }

    function draw() {
      if (!plan) return;
      clear(body);
      const all = shown(plan.rows);
      body.appendChild(el('p', 'pt-sheet-note', plan.catchup
        ? 'The first review. Every active step that differs from today’s playbook, after each client’s approved overrides. Nothing is ticked: tick what should be brought in line. Whatever is left unticked is recorded as edited by hand and kept.'
        : 'What the playbook edits would do to campaigns already running. Steps that are done, skipped, moved, in progress, past, added by hand or not matched are never touched. Nothing changes until you apply.'));

      const pick = el('div', 'pt-pb-who');
      const sel = el('select', 'pt-select') as HTMLSelectElement;
      sel.dataset.syncClient = '1';
      sel.setAttribute('aria-label', 'Show one client');
      for (const [v, t] of [['', 'All clients'], ...plan.clients.map((c) => [c.id, c.name])]) {
        const o = el('option', undefined, t) as HTMLOptionElement;
        o.value = v; o.selected = flat(v) === flat(only);
        sel.appendChild(o);
      }
      sel.addEventListener('change', () => { only = sel.value; draw(); });
      pick.append(el('span', 'pt-whobar-label', 'Showing'), sel);
      const old = only && host.openOld ? clients.find((c) => flat(c.pageId) === flat(only)) : null;
      if (old) {
        const b = el('button', 'pt-count-quiet', 'Earlier updates and their undo') as HTMLButtonElement;
        b.type = 'button';
        b.dataset.syncOld = '1';
        b.addEventListener('click', () => { close(); host.openOld!(old); });
        pick.appendChild(b);
      }
      body.appendChild(pick);
      if (plan.last) body.appendChild(lastEl(plan.last));

      const n = all.filter((r) => ticked.has(r.key)).length;
      const sum = el('p', 'pt-up-sum');
      sum.dataset.syncSum = '1';
      sum.textContent = plan.catchup
        ? `${plural(all.length, 'difference')} on ${plural(new Set(all.map((r) => r.stepId)).size, 'step')} · ${n} ticked`
        : `${all.filter((r) => r.group === 'will').length} will update · ${all.filter((r) => r.group === 'kept').length} kept · ${all.filter((r) => r.group === 'flag').length} flagged · ${n} ticked`;
      body.appendChild(sum);
      const months = monthsEl();
      if (months) body.appendChild(months);

      const wrap = el('div', 'pt-up-moments');
      const whereAll = (r: SyncRow) => `${nameOf(r.clientId)} · ${momentOf(r.momentId)?.title ?? ''}${momentOf(r.momentId)?.date ? ` · ${shortDay(momentOf(r.momentId)!.date!)}` : ''}`;
      if (plan.catchup) {
        for (const [title, test] of FIELD_GROUPS) {
          const rows = all.filter(test);
          if (rows.length) wrap.appendChild(section(title, title, rows, whereAll, false));
        }
      } else {
        // By client, then moment; inside a moment, by what will happen.
        const quiet = (id: string) => all.filter((r) => flat(r.momentId) === flat(id)).every((r) => r.group === 'kept');
        const moments = [...new Set(all.map((r) => flat(r.momentId)))]
          .map((id) => momentOf(id)).filter((m): m is NonNullable<typeof m> => !!m)
          // Moments with something to decide come first.
          .sort((a, b) => Number(quiet(a.id)) - Number(quiet(b.id))
            || nameOf(a.clientId).localeCompare(nameOf(b.clientId)) || String(a.date).localeCompare(String(b.date)));
        for (const m of moments) {
          const rows = all.filter((r) => flat(r.momentId) === flat(m.id));
          const order = ['will', 'flag', 'kept'];
          rows.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
          wrap.appendChild(section(m.id, `${nameOf(m.clientId)} · ${m.title}${m.date ? ` · ${shortDay(m.date)}` : ''}`,
            rows, (r) => GROUP_LABEL[r.group] ?? '', rows.some((r) => r.group !== 'kept')));
        }
        if (!all.length) wrap.appendChild(el('p', 'pt-mp-clear', 'Every active step is in line with the playbooks.'));
      }
      body.appendChild(wrap);
      body.appendChild(untouchedEl(shown(plan.untouched)));

      const total = plan.rows.filter((r) => ticked.has(r.key)).length;
      const hidden = total - n;
      go.textContent = total ? `Apply ${plural(total, 'change')} to active campaigns` : 'Nothing ticked';
      go.disabled = busy || !total;
      if (hidden > 0) body.appendChild(el('p', 'pt-pb-warn', `${plural(hidden, 'ticked row')} belong to other clients and will be applied too. Show all clients to see them.`));
      future.textContent = plan.catchup ? 'Dismiss the catch-up' : 'Future campaigns only';
      future.disabled = busy || (!plan.catchup && !plan.changed.length);
      future.title = plan.catchup
        ? 'Change nothing. Every difference listed here is recorded as edited by hand.'
        : 'Change no campaign. These copies show as kept in later reviews, where they can still be ticked.';
    }

    /** Drive a job to its end, a batch a request. */
    async function run(action: 'run' | 'undo', job: JobSum) {
      busy = true; go.disabled = true; future.disabled = true; cancel.disabled = true;
      clear(body);
      const label = el('p', 'pt-sync-progress-label');
      const bar = el('progress', 'pt-sync-progress') as HTMLProgressElement;
      bar.max = Math.max(1, job.writes); bar.value = action === 'run' ? job.done : 0;
      bar.dataset.syncProgress = '1';
      body.append(label, bar, el('p', 'pt-sheet-note', 'Keep this open. If it stops, open the Review again and press Resume: nothing is lost and nothing is written twice.'));
      let sum: JobSum = job;
      let finished = false, stalled = 0;
      for (let round = 0; round < 400 && !finished; round++) {
        label.textContent = `${action === 'run' ? 'Writing' : 'Putting back'}… ${bar.value} of ${bar.max}`;
        const res = await host.send('POST', URL, { action, id: job.id });
        if (!res.ok || !res.json?.ok) {
          // A dropped request is tried again a few times before it is
          // called a stop.
          if (++stalled > 3) break;
          await new Promise((r) => setTimeout(r, 1500 * stalled));
          continue;
        }
        const p = res.json.progress as { done: number; total: number; finished: boolean };
        stalled = p.done > bar.value ? 0 : stalled + 1;
        bar.max = Math.max(1, p.total); bar.value = p.done;
        sum = res.json.job as JobSum;
        finished = p.finished;
        if (stalled > 6) break;
      }
      busy = false; cancel.disabled = false;
      await host.changed();
      clear(body);
      const res = el('div', 'pt-sync-result');
      res.dataset.syncResult = finished ? action : 'stopped';
      if (!finished) {
        res.appendChild(el('p', 'pt-pb-warn', `That stopped at ${sum.done} of ${plural(sum.writes, 'write')}. Nothing is lost.`));
        const again = el('button', 'pt-btn pt-btn-primary', action === 'run' ? 'Resume' : 'Resume the undo') as HTMLButtonElement;
        again.type = 'button'; again.dataset.syncResume = '1';
        again.addEventListener('click', () => { void run(action, sum); });
        res.appendChild(again);
      } else if (action === 'undo') {
        res.appendChild(el('p', 'pt-mp-clear', `Sync undone: ${plural(sum.writes, 'row')} put back as they were.`));
      } else {
        res.appendChild(el('p', 'pt-mp-clear',
          `Done: ${plural(sum.steps, 'step')} updated, ${plural(sum.pieces, 'piece')} moved or skipped with them, ${plural(sum.added, 'step')} added.`));
        if (sum.failed.length) {
          res.appendChild(el('p', 'pt-pb-warn', `${plural(sum.failed.length, 'row')} could not be written and were left as they were: ${sum.failed.slice(0, 8).join(' · ')}`));
        }
        const undo = el('button', 'pt-btn', 'Undo last sync') as HTMLButtonElement;
        undo.type = 'button'; undo.dataset.syncUndo = '1'; undo.dataset.tour = 'hq.sync.undo';
        undo.addEventListener('click', () => { void run('undo', sum); });
        const log = el('button', 'pt-btn', 'Every row it changed') as HTMLButtonElement;
        log.type = 'button'; log.dataset.syncLog = '1';
        log.addEventListener('click', () => { void showLog(sum.id); });
        const acts = el('div', 'pt-sync-acts');
        acts.append(undo, tourSlot('hq.sync.undo'), log);
        res.appendChild(acts);
      }
      const back = el('button', 'pt-count-quiet', 'Back to the review') as HTMLButtonElement;
      back.type = 'button';
      back.addEventListener('click', () => { void load(); });
      res.appendChild(back);
      body.appendChild(res);
      go.textContent = 'Nothing ticked';
    }

    async function showLog(id: string) {
      const res = await host.send('POST', URL, { action: 'log', id });
      if (!res.ok || !res.json?.ok) { host.toast('The log did not load. Try again.', true); return; }
      clear(body);
      const rows = res.json.rows as Array<{ what: string; title: string; changes: Array<{ field: string; from: string | null; to: string | null }>; done: boolean; failed: boolean; undone: boolean }>;
      body.appendChild(el('p', 'pt-up-sum', `Sync of ${when(String(res.json.job.at))}: ${plural(rows.length, 'row')}`));
      const ul = el('ul', 'pt-sync-list');
      ul.dataset.syncLogRows = '1';
      for (const r of rows) {
        const state = r.failed ? 'not written' : r.undone ? 'put back' : r.done ? 'written' : 'waiting';
        const ch = r.changes.map((c) => `${c.field}: ${(c.from ?? 'nothing').slice(0, 80)} → ${(c.to ?? 'nothing').slice(0, 80)}`).join('; ');
        ul.appendChild(el('li', undefined, `${r.what} · ${r.title} (${state})${ch ? `. ${ch}` : ''}`));
      }
      body.appendChild(ul);
      const back = el('button', 'pt-count-quiet', 'Back to the review') as HTMLButtonElement;
      back.type = 'button';
      back.addEventListener('click', () => { void load(); });
      body.appendChild(back);
    }

    async function start(mode: 'apply' | 'future') {
      if (!plan || busy) return;
      busy = true; go.disabled = true; future.disabled = true;
      const res = await host.send('POST', URL, { action: 'start', mode, keys: mode === 'apply' ? [...ticked] : [] });
      busy = false;
      if (!res.ok || !res.json?.ok) {
        host.toast(res.json?.error === 'job_running' ? 'An earlier sync has not finished. Resume it first.' : 'That did not start. Nothing was changed.', true);
        await load();
        return;
      }
      if (res.json.future) {
        host.toast(plan.catchup ? 'Catch-up dismissed. Changes are tracked from now.' : 'Set aside for future campaigns only.');
        await host.changed();
        close();
        return;
      }
      await run('run', res.json.job as JobSum);
    }

    future.addEventListener('click', () => { void start('future'); });
    form.addEventListener('submit', (ev) => { ev.preventDefault(); if (!go.disabled) void start('apply'); });
    void load();
  });
}
