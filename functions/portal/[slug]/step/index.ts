/* ──────────────────────────────────────────────────────────────
   POST /portal/<slug>/step — one of us adds a step to a moment by
   hand, from HQ.

   Blueprint only. A client session gets the 404 everything else
   here gives.

   It writes one Campaign Calendar row: Kind = Step, this client, the
   moment asked for (checked to be this client's), Status = Not
   Started, and Added by Hand ticked. That mark is what a playbook
   reads to leave the step alone. Master Step ID stays empty.

   A content piece of ours also gets its Content Pipeline row, made by
   the same code a playbook's content step uses, so it counts toward
   the month the same way.

   Nothing here writes to Client To-Dos. A step is not a to-do.
   ────────────────────────────────────────────────────────────── */

import { HAND_PROP, handPlanned, momentPlaybook, readHandStep } from '../../../../src/data/hand-step';
import { isDeliverableFlow, piecesForStep, sessionFeeding } from '../../../../src/data/pieces';
import { linkMade } from '../../../../src/server/card-edit';
import { createPiece, fetchClientCalendar, shapeStep } from '../../../../src/server/pieces';
import { createIn, stepProperties } from '../../../../src/server/playbooks';
import { portalNotFound } from '../../../../src/server/portal-auth';
import { CALENDAR_DB } from '../../../../src/server/portal-notion';
import { beginWrite, bustDataCache, writeOk, type WriteEnv } from '../../../../src/server/portal-write-shared';

const same = (a: string | null | undefined, b: string) => (a ?? '').replace(/-/g, '') === b.replace(/-/g, '');

export const onRequestPost: PagesFunction<WriteEnv> = async ({ request, env, params }) => {
  const begun = await beginWrite(request, env, params.slug, { schema: false });
  if (!begun.ok) return begun.response;
  const { ctx } = begun;
  if (ctx.viewer.role !== 'admin') return portalNotFound();

  const ask = readHandStep(ctx.body, ctx.record.type.flows);
  if (!ask) return writeOk({ ok: false, error: 'invalid' }, 400);

  // The moment is looked up among this client's own, never trusted
  // from the request: an id for somebody else's moment finds nothing.
  const cal = await fetchClientCalendar(env.NOTION_TOKEN, ctx.record.pageId, ctx.record.client.artist,
    { momentId: ask.momentId });
  const moment = cal.moments.find((m) => same(m.id, ask.momentId));
  if (!moment) return portalNotFound();
  const onMoment = cal.steps.filter((s) => same(s.momentId, ask.momentId));

  const planned = handPlanned(ask, moment.date, momentPlaybook(onMoment));
  const made = await createIn(env.NOTION_TOKEN, CALENDAR_DB, {
    ...stepProperties(planned, ctx.record.pageId, moment.id, { hidden: moment.hidden }),
    [HAND_PROP]: { checkbox: true },
  }, 'a step added by hand');
  if (!made) return writeOk({ ok: false, error: 'write_failed' }, 502);

  // Its Content Pipeline row, when it is a piece we post. A client
  // type that is delivered to rather than posted for has none.
  let pieces = 0;
  let owed = 0;
  if (isDeliverableFlow(planned.flow) && !ctx.record.type.features.deliveries) {
    const step = shapeStep(made);
    const rows = piecesForStep(step, moment, [...onMoment, step]);
    owed = rows.length;
    const links: Array<{ sessionId: string; pieceId: string; was: readonly string[] }> = [];
    for (const row of rows) {
      const page = await createPiece(env.NOTION_TOKEN, { ...row, stepId: step.id }, ctx.record.pageId);
      if (!page) continue;
      pieces++;
      // Filmed by the client: tie it to the film session it waits on.
      const session = sessionFeeding(step, [...onMoment, step], row.filmBy);
      if (session) links.push({ sessionId: session.id, pieceId: String(page.id), was: session.feeds ?? [] });
    }
    if (links.length) await linkMade(env.NOTION_TOKEN, links);
  }

  await bustDataCache(ctx.slug, env);
  return writeOk({ ok: true, id: String(made.id), pieces, piecesMissing: owed - pieces, playbook: planned.playbook });
};

export const onRequest: PagesFunction<WriteEnv> = async ({ request, next }) => {
  if (request.method === 'POST') return next();
  return portalNotFound();
};
