/* ──────────────────────────────────────────────────────────────
   Which playbook step a campaign step came from.

   The link is Master Step ID. Steps made before that id was kept
   have none, and this file is how they are given one: once, from a
   preview a person approves.

   Three strengths of evidence, kept apart so nothing is guessed:

     clean     the id it already carries, or the title: a master's
               own, a master's with a place filled in, a listed old
               wording, or a retired master's.
     override  the title is the one this client's own approved reword
               gives a master, and that override names the master.
     longer    the title is a master's with something added on the
               end, and the same master is the only one in that phase
               on that offset.
     reworded  the title is different, but one master and only one
               sits in that playbook, phase and offset. Never ticked
               for anyone: a person looks at each.

   Anything else is unmatched and is left alone.
   ────────────────────────────────────────────────────────────── */

import { matchMaster } from './playbook-update';
import type { MasterStep } from './playbooks';

export type MatchStrength = 'id' | 'clean' | 'override' | 'longer' | 'reworded' | 'none';

export interface StepMatch {
  strength: MatchStrength;
  master: MasterStep | null;
  /** In words, for the preview. */
  how: string;
}

export interface MatchableStep {
  title: string;
  playbook: string | null;
  phase: string | null;
  offset: number | null;
  masterId?: string | null;
}

const flat = (id: string | null | undefined) => (id ?? '').replace(/-/g, '').toLowerCase();
const norm = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/\s+/g, ' ').trim().toLowerCase();

const HOW: Record<string, string> = {
  title: 'same title',
  placeholder: 'same title, with a name filled in',
  alias: 'a listed old wording',
  retired: 'a retired step, same title',
};

/** A client's approved reword: the title it gives, and the master. */
export interface ApprovedReword { title: string; masterId: string }

export function matchStep(
  step: MatchableStep, masters: readonly MasterStep[], rewords: readonly ApprovedReword[] = [],
): StepMatch {
  if (step.masterId) {
    const mine = masters.find((m) => flat(m.id) === flat(step.masterId));
    if (mine) return { strength: 'id', master: mine, how: 'its Master Step ID' };
    // An id for a master that is gone, or for a step an override
    // added: it is already linked, and nothing here should relink it.
    return { strength: 'id', master: null, how: 'its Master Step ID (the playbook step is gone, or a client override added it)' };
  }
  if (!step.playbook) return { strength: 'none', master: null, how: 'no playbook on the step' };

  const hit = matchMaster({ title: step.title, playbook: step.playbook }, masters);
  if (hit) return { strength: 'clean', master: hit.master, how: HOW[hit.by] ?? hit.by };

  const live = masters.filter((m) => m.playbook === step.playbook);
  const title = norm(step.title);
  const worded = rewords.filter((r) => norm(r.title) === title)
    .map((r) => live.find((m) => flat(m.id) === flat(r.masterId)))
    .filter((m): m is MasterStep => !!m);
  if (worded.length && worded.every((m) => m.id === worded[0].id)) {
    return { strength: 'override', master: worded[0], how: 'this client’s approved reword of the playbook step' };
  }
  const there = live.filter((m) => m.phase === step.phase && m.offset === step.offset && step.offset !== null);
  const longer = there.filter((m) => title.startsWith(norm(m.title)) && title.length > norm(m.title).length);
  if (longer.length === 1 && there.length === 1) {
    return { strength: 'longer', master: longer[0], how: 'the title starts with the playbook step’s, and it is the only step in that phase on that day' };
  }
  if (there.length === 1) {
    return { strength: 'reworded', master: there[0], how: 'different title; the only playbook step in that phase on that day' };
  }
  return { strength: 'none', master: null, how: 'nothing in the playbook has this title, or this phase and day' };
}
