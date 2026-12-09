/* ──────────────────────────────────────────────────────────────
   A step one of us adds to a moment by hand, from HQ.

   It is a Campaign Calendar row like any other step, with one mark
   on it: Added by Hand. That mark is what keeps a playbook from ever
   touching it. Master Step ID is no use for that: most steps made
   before the id was kept have none either.

   This file is the rules: what the form may ask for, and the step it
   turns into. No Notion, no screen.
   ────────────────────────────────────────────────────────────── */

import { CARD_TEXT_MAX, CARD_TITLE_MAX, cleanCardText, cleanCardTitle } from './card-edit';
import { isDeliverableFlow, isPieceMedia, isPriority, MAX_PIECES } from './pieces';
import type { PlannedStep } from './playbooks';
import { flowOwner, isIsoDay, isStepFlow, type StepFlow } from './portal';

export const HAND_PROP = 'Added by Hand';

export const HAND_KINDS = ['content', 'task', 'film'] as const;
export type HandKind = typeof HAND_KINDS[number];

export const HAND_KIND_LABEL: Record<HandKind, string> = {
  content: 'Content piece',
  task: 'Task',
  film: 'Film session',
};

const TASK_FLOWS = ['Blueprint task', 'Client task'];
const FILM_FLOW = 'Client film session';

/** The Flow options that fit a kind, out of the ones this client's
 *  type has, in the order its pickers list them. */
export function handFlows(kind: HandKind, typeFlows: readonly string[]): string[] {
  if (kind === 'film') return typeFlows.includes(FILM_FLOW) ? [FILM_FLOW] : [];
  if (kind === 'task') return typeFlows.filter((f) => TASK_FLOWS.includes(f));
  return typeFlows.filter((f) => f !== FILM_FLOW && !TASK_FLOWS.includes(f));
}

export interface HandStepAsk {
  momentId: string;
  title: string;
  kind: HandKind;
  flow: string;
  date: string;
  notes: string;
  brief: string;
  where: string;
  defaultMedia: string | null;
  pieces: number | null;
  priority: string | null;
}

const ID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;

/**
 * What the form sent, checked. Null when anything in it is wrong: a
 * step is not half made.
 */
export function readHandStep(body: Record<string, unknown>, typeFlows: readonly string[]): HandStepAsk | null {
  const momentId = body.momentId;
  if (typeof momentId !== 'string' || !ID.test(momentId)) return null;
  const title = cleanCardTitle(body.title);
  if (!title) return null;
  const kind = body.kind as HandKind;
  if (!HAND_KINDS.includes(kind)) return null;
  const flows = handFlows(kind, typeFlows);
  const flow = kind === 'film' ? flows[0] : body.flow;
  if (typeof flow !== 'string' || !flows.includes(flow) || !isStepFlow(flow)) return null;
  if (!isIsoDay(body.date)) return null;
  const notes = cleanCardText(body.notes ?? '');
  const brief = cleanCardText(body.brief ?? '');
  const where = cleanCardText(body.where ?? '');
  if (notes === undefined || brief === undefined || where === undefined) return null;

  const content = kind === 'content';
  let defaultMedia: string | null = null;
  let pieces: number | null = null;
  let priority: string | null = null;
  if (content) {
    if (body.defaultMedia != null && body.defaultMedia !== '') {
      if (!isPieceMedia(body.defaultMedia)) return null;
      defaultMedia = body.defaultMedia;
    }
    if (body.pieces != null && body.pieces !== '') {
      const n = Number(body.pieces);
      if (!Number.isInteger(n) || n < 1 || n > MAX_PIECES) return null;
      pieces = n;
    }
    if (body.priority != null && body.priority !== '') {
      if (!isPriority(body.priority)) return null;
      priority = body.priority;
    }
  }
  return {
    momentId, title, kind, flow, date: body.date as string, notes, brief,
    where: content ? where : '', defaultMedia, pieces, priority,
  };
}

const dayNumber = (iso: string): number => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 86_400_000);

/**
 * The step to write.
 *
 * Owner follows Flow, the way it does for a playbook's step. The
 * offset is how far the date is from the moment, kept so the step
 * holds its distance. Phase is left empty: a phase belongs to a
 * playbook's own plan, and guessing one would file the step under a
 * week it was never part of.
 */
export function handPlanned(ask: HandStepAsk, momentDate: string | null, playbook: string | null): PlannedStep {
  const delivers = isDeliverableFlow(ask.flow);
  return {
    title: ask.title.slice(0, CARD_TITLE_MAX),
    playbook: playbook ?? (null as unknown as string),
    phase: null,
    offset: momentDate ? dayNumber(ask.date) - dayNumber(momentDate) : null,
    date: ask.date,
    flow: ask.flow,
    owner: flowOwner(ask.flow as StepFlow),
    type: ask.kind === 'content' ? 'Content' : 'Admin',
    notes: ask.notes.slice(0, CARD_TEXT_MAX) || null,
    brief: ask.brief.slice(0, CARD_TEXT_MAX) || null,
    where: ask.where || null,
    why: null,
    priority: delivers ? ask.priority : null,
    defaultMedia: delivers ? ask.defaultMedia : null,
    pieces: delivers ? (ask.pieces ?? 1) : null,
  };
}

/** The playbook a moment's campaign runs on: the one most of its
 *  steps carry. Null when it has no steps, or none with a playbook. */
export function momentPlaybook(steps: ReadonlyArray<{ playbook: string | null; handAdded?: boolean }>): string | null {
  const n = new Map<string, number>();
  for (const s of steps) if (s.playbook && !s.handAdded) n.set(s.playbook, (n.get(s.playbook) ?? 0) + 1);
  if (!n.size) for (const s of steps) if (s.playbook) n.set(s.playbook, (n.get(s.playbook) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}
