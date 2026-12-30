/* ─────────────────────────────────────────────────────────────────
   /portal/hq/vault/dry — a dry run of the Vault's new reading of
   Drive, for one of us.

     GET   ?client=<slug>   a plain page that runs it and prints what
                            would change
     POST  { client, state? }   one step; see src/server/vault-dry.ts

   Admin only. It reads Drive and the Vault and changes nothing either
   shows: what it finds goes on its own scratch pad.
   ───────────────────────────────────────────────────────────────── */

import { beginHq, hqJson, type HqEnv } from '../../../../src/server/hq-auth';
import { isValidSlug, normaliseSlug, portalNotFound } from '../../../../src/server/portal-auth';
import { findClientBySlug } from '../../../../src/server/portal-notion';
import { isJsonRequest, isSameOrigin, readJsonBody } from '../../../../src/server/portal-write';
import { dryStep } from '../../../../src/server/vault-dry';
import type { VaultEnv } from '../../../../src/server/vault-sync';

type Env = HqEnv & VaultEnv;

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>Vault dry run</title>
<style>
  body { font: 15px/1.5 system-ui, sans-serif; color: #16213a; background: #f4f7fb; margin: 0; padding: 20px; }
  main { max-width: 760px; margin: 0 auto; }
  h1 { font-size: 1.2rem; margin: 0 0 4px; } h2 { font-size: 1rem; margin: 24px 0 8px; }
  p { margin: 6px 0; } .muted { color: #5b6880; }
  table { border-collapse: collapse; width: 100%; background: #fff; border: 1px solid #dfe5ee; border-radius: 8px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #eef2f7; font-variant-numeric: tabular-nums; }
  th { font-size: .78rem; text-transform: uppercase; letter-spacing: .04em; color: #5b6880; }
  td.n, th.n { text-align: right; }
  .bad { color: #b3261e; font-weight: 600; } .good { color: #1b7a3d; font-weight: 600; }
  ul { margin: 6px 0; padding-left: 20px; } li { margin: 2px 0; word-break: break-word; }
</style></head><body><main>
<h1>Vault dry run</h1>
<p class="muted">Reads Drive by the new rules and compares. Nothing in the Vault or in Drive is changed.</p>
<p id="status">Starting.</p>
<div id="out"></div>
</main><script>
(async () => {
  const slug = new URLSearchParams(location.search).get('client') || '';
  const status = document.getElementById('status');
  const out = document.getElementById('out');
  const add = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; out.appendChild(e); return e; };
  if (!slug) { status.textContent = 'Add ?client=<slug> to the address, for example ?client=sean-comma.'; return; }
  let state = null;
  for (let i = 0; i < 2000; i += 1) {
    let got;
    try {
      const res = await fetch(location.pathname, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client: slug, state }) });
      if (!res.ok) { status.textContent = 'Stopped: the server answered ' + res.status + '.'; return; }
      got = await res.json();
    } catch (e) { status.textContent = 'Stopped: no answer from the server.'; return; }
    if (!got.ok) { status.textContent = 'Stopped: ' + got.note; return; }
    if (!got.done) { state = got.state; status.textContent = 'Reading ' + slug + ': ' + got.progress.files.toLocaleString() + ' files in ' + got.progress.folders.toLocaleString() + ' folders so far, ' + got.progress.left.toLocaleString() + ' folders to go.'; continue; }
    const r = got.report;
    status.textContent = 'Done: ' + slug + '.';
    add('h2', 'Each view, before and after');
    const t = add('table');
    const row = (cells, head) => { const tr = document.createElement('tr'); cells.forEach((c, n) => { const td = document.createElement(head ? 'th' : 'td'); td.textContent = typeof c === 'number' ? c.toLocaleString() : c; if (n) td.className = 'n'; tr.appendChild(td); }); t.appendChild(tr); };
    row(['View', 'Now', 'After', 'Change'], true);
    const line = (label, k) => { const d = r.after[k] - r.before[k]; row([label, r.before[k], r.after[k], (d > 0 ? '+' : '') + d.toLocaleString()]); };
    line('Everything', 'everything'); line('Keepers', 'keepers'); line('Unsorted', 'unsorted');
    line('By moment: moments', 'moments'); line('By moment: No moment yet', 'noMoment'); line('Needs a moment (HQ)', 'needsMoment');
    add('h2', 'Files that show today and were not found');
    if (!r.gone.length) add('p', 'None. Every file showing today is still there.', 'good');
    else { add('p', r.gone.length + (r.gone.length >= 500 ? ' or more' : '') + ' would be marked missing:', 'bad'); const ul = add('ul'); r.gone.forEach((g) => { const li = document.createElement('li'); li.textContent = g.path + ' / ' + g.name; ul.appendChild(li); }); }
    if (r.unread) add('p', r.unread.toLocaleString() + ' files sit under a folder this run could not read. They stay exactly as they are.', 'muted');
    add('h2', 'New files: ' + r.newFiles.toLocaleString());
    if (r.added.length) { const ul = add('ul'); r.added.forEach((a) => { const li = document.createElement('li'); li.textContent = a.n.toLocaleString() + ' ' + a.kind + ' under ' + (a.show ? '"' + a.show + '"' : 'No moment yet'); ul.appendChild(li); }); }
    add('h2', 'Files whose moment would read differently');
    if (!r.renamed.length) add('p', 'None.');
    else { const ul = add('ul'); r.renamed.forEach((a) => { const li = document.createElement('li'); li.textContent = a.n.toLocaleString() + ': ' + (a.was ? '"' + a.was + '"' : 'No moment yet') + ' becomes ' + (a.now ? '"' + a.now + '"' : 'No moment yet'); ul.appendChild(li); }); }
    add('h2', 'What was read');
    { const ul = add('ul'); got.roots.forEach((x) => { const li = document.createElement('li'); li.textContent = x.name + ': ' + x.files.toLocaleString() + ' files'; ul.appendChild(li); });
      const li = document.createElement('li'); li.textContent = got.shortcuts.toLocaleString() + ' shortcuts seen, ' + got.followed.toLocaleString() + ' folder shortcuts followed'; ul.appendChild(li); }
    if (got.notes.length) { add('h2', 'Could not be read'); const ul = add('ul'); got.notes.forEach((n) => { const li = document.createElement('li'); li.textContent = n; ul.appendChild(li); }); }
    add('p', 'Moments are shown by folder name. A sync then links them to the calendar where a name and date match, as it does today.', 'muted');
    return;
  }
  status.textContent = 'Stopped: too many steps.';
})();
</script></body></html>`;

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const gate = await beginHq(request, env);
  if (!gate.ok) return gate.response;
  return new Response(PAGE, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, private', 'X-Robots-Tag': 'noindex, nofollow' },
  });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const gate = await beginHq(request, env);
  if (!gate.ok) return gate.response;
  if (!isSameOrigin(request) || !isJsonRequest(request)) return portalNotFound();
  const body = await readJsonBody(request);
  const slug = normaliseSlug(String(body?.client ?? ''));
  if (!body || !isValidSlug(slug)) return portalNotFound();
  try {
    const record = await findClientBySlug(env.NOTION_TOKEN, slug);
    if (!record) return hqJson({ ok: false, note: 'No client with that slug.' });
    return hqJson(await dryStep(env, record, body.state ?? null));
  } catch (err) {
    console.error('vault dry run: a step threw', slug, String((err as Error)?.message ?? err));
    return hqJson({ ok: false, note: 'A step failed. Run it again.' });
  }
};

export const onRequest: PagesFunction<Env> = async ({ request, next }) => {
  if (request.method === 'GET' || request.method === 'POST') return next();
  return portalNotFound();
};
