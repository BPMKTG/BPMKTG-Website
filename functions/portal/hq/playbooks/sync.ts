/* ──────────────────────────────────────────────────────────────
   POST /portal/hq/playbooks/sync — bring playbook edits to the
   campaigns that already have the playbook applied.

   Blueprint only, like everything under /portal/hq. One endpoint,
   told what to do by `action`:

     status    is there anything to review? The playbooks now, beside
               the playbooks as last synced. Reads the masters and
               nothing else.
     preview   the whole plan: every row, ticked or not, and why.
               Nothing is written.
     start     freeze the rows that were left ticked into a job, or
               ("future") set the changes aside without touching a
               campaign. Still nothing written to Notion.
     run       the next batch of a job's writes. The browser calls it
               until the job says it is finished.
     undo      take the last job back, a batch at a time.
     log       every row a job changed, with what it held before.

   The browser names rows by key and never says what they hold. What
   is written is worked out here, from Notion, when the job starts.
   ────────────────────────────────────────────────────────────── */

import { hqJson, type HqEnv } from '../../../../src/server/hq-auth';
import { dropHq, today, type HqDataEnv } from '../../../../src/server/hq-data';
import { dropPortalData, portalNotFound } from '../../../../src/server/portal-auth';
import { fetchClientCalendar } from '../../../../src/server/pieces';
import { beginPlaybookWrite, fetchMasters } from '../../../../src/server/playbooks';
import {
  buildJob, isJobId, jobSummary, planFrom, readJob, readLast, readRecord, readSyncState, restoreRecord,
  runJob, saveJob, saveLast, undoJob, writeRecord, type SyncBucket, type SyncJob,
} from '../../../../src/server/playbook-sync';
import { changedMasters } from '../../../../src/data/playbook-sync';

interface Env extends HqEnv, HqDataEnv {
  NOTION_TOKEN: string;
  REPORTS_BUCKET?: SyncBucket;
}

/** Writes to Notion in one request. Each is awaited in turn, and a
 *  retry waits, so this is also what keeps a request short. */
const BATCH = 18;

const lastJob = async (bucket: SyncBucket): Promise<SyncJob | null> => {
  const last = await readLast(bucket);
  return last && isJobId(last.id) ? readJob(bucket, last.id) : null;
};

async function dropCaches(env: Env, slugs: readonly string[]): Promise<void> {
  await Promise.all([dropHq(env), ...slugs.map((s) => dropPortalData(s))]);
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const gate = await beginPlaybookWrite(request, env);
  if (!gate.ok) return gate.response;
  const body = gate.body;
  const bucket = env.REPORTS_BUCKET;
  if (!bucket) return hqJson({ ok: false, error: 'no_storage' }, 503);
  const token = env.NOTION_TOKEN;
  const action = String(body.action ?? '');

  if (action === 'status') {
    const [record, masters, last] = await Promise.all([readRecord(bucket), fetchMasters(token), lastJob(bucket)]);
    return hqJson({
      ok: true,
      catchup: !record,
      record: record ? { at: record.at, how: record.how } : null,
      changed: record ? changedMasters(record.masters, masters) : [],
      last: last ? jobSummary(last) : null,
    });
  }

  if (action === 'preview') {
    const [record, state, last] = await Promise.all([readRecord(bucket), readSyncState(token), lastJob(bucket)]);
    const plan = planFrom(state, record, today());
    return hqJson({
      ok: true, today: today(),
      ...plan,
      clients: state.clients.map((c) => ({ id: c.id, name: c.name })),
      moments: state.moments.map((m) => ({ id: m.id, clientId: m.clientId, title: m.title, date: m.date })),
      last: last ? jobSummary(last) : null,
    });
  }

  if (action === 'start') {
    const mode = body.mode === 'future' ? 'future' : 'apply';
    const keys = Array.isArray(body.keys) ? body.keys.filter((k): k is string => typeof k === 'string').slice(0, 5000) : [];
    const running = await lastJob(bucket);
    if (running && (running.state === 'running' || running.state === 'undoing')) {
      return hqJson({ ok: false, error: 'job_running', job: jobSummary(running) }, 409);
    }
    const [record, state] = await Promise.all([readRecord(bucket), readSyncState(token)]);
    const at = new Date().toISOString();
    const by = 'Blueprint';

    // Set aside: the record moves on and no campaign is touched. The
    // copies that differ show as kept in every later review.
    if (mode === 'future' || !keys.length) {
      await writeRecord(bucket, state.masters, by, mode === 'future' ? 'future campaigns only' : 'nothing ticked', at);
      return hqJson({ ok: true, future: true });
    }

    const plan = planFrom(state, record, today());
    const job = buildJob(plan, new Set(keys), state, { id: at.replace(/[:.]/g, '-'), at, by, record });
    if (!job.ops.length) {
      await writeRecord(bucket, state.masters, by, 'nothing to write', at);
      return hqJson({ ok: true, future: true });
    }
    await saveJob(bucket, job);
    await saveLast(bucket, job.id);
    return hqJson({ ok: true, job: jobSummary(job) });
  }

  if (action === 'run' || action === 'undo') {
    const job = isJobId(body.id) ? await readJob(bucket, body.id) : await lastJob(bucket);
    if (!job) return portalNotFound();

    if (action === 'run') {
      if (job.state !== 'running') return hqJson({ ok: true, progress: { done: job.ops.length, total: job.ops.length, failed: 0, finished: true }, job: jobSummary(job) });
      const names = new Map<string, string>();
      const progress = await runJob(token, bucket, job, BATCH, async (clientId, momentId) =>
        (await fetchClientCalendar(token, clientId, names.get(clientId) ?? '', { momentId })).steps);
      if (progress.finished) {
        // The record moves on only when every write has been tried.
        await writeRecord(bucket, job.recordAfter, job.by, job.catchup ? 'catch-up applied' : 'sync applied', new Date().toISOString());
        await dropCaches(env, job.slugs);
      }
      return hqJson({ ok: true, progress, job: jobSummary(job) });
    }

    // Only the most recent job can be taken back: an older one may
    // have been written over since.
    const last = await readLast(bucket);
    if (!last || last.id !== job.id) return hqJson({ ok: false, error: 'not_last' }, 409);
    if (job.state === 'undone') return hqJson({ ok: true, progress: { done: job.ops.length, total: job.ops.length, failed: 0, finished: true }, job: jobSummary(job) });
    const progress = await undoJob(token, bucket, job, BATCH);
    if (progress.finished) {
      await restoreRecord(bucket, job.recordBefore);
      await dropCaches(env, job.slugs);
    }
    return hqJson({ ok: true, progress, job: jobSummary(job) });
  }

  if (action === 'log') {
    const job = isJobId(body.id) ? await readJob(bucket, body.id) : await lastJob(bucket);
    if (!job) return portalNotFound();
    return hqJson({
      ok: true, job: jobSummary(job),
      rows: job.ops.map((o) => (o.kind === 'patch'
        ? { what: o.target, title: o.title, changes: o.log, done: !!o.done, failed: !!o.failed, undone: !!o.undone }
        : { what: 'added step', title: o.title, changes: [], done: !!o.done, failed: !!o.failed, undone: !!o.undone })),
    });
  }

  return hqJson({ ok: false, error: 'invalid' }, 400);
};

export const onRequest: PagesFunction<Env> = async ({ request, next }) => {
  if (request.method === 'POST') return next();
  return portalNotFound();
};
