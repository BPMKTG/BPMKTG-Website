/* ──────────────────────────────────────────────────────────────
   "Delete moment": the question, and then the deleting.

   Shared by the client's portal and HQ, like the sheet it opens in.
   The server decides what goes and what stays; this asks it first
   (a preview that writes nothing), says so in plain numbers, and only
   then sends the delete. A moment with more rows than one request
   can write is finished by asking again, and the sheet says how far
   it has got.
   ────────────────────────────────────────────────────────────── */

import { el } from './portal-dom';
import { openSheet } from './portal-sheet';

export interface MomentDeleteHost {
  slug: string;
  id: string;
  title: string;
  /** A client is told Blueprint can bring it back; one of us is told
   *  where. */
  role: 'client' | 'admin';
  toast: (text: string, bad?: boolean) => void;
  /** It is gone. Redraw without it. */
  done: (out: { steps: number; pieces: number; kept: number }) => void;
}

interface Reply { status: number; body: any }

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What the sheet says will happen, from the server's counts. */
export function momentDeleteLines(p: {
  steps: number; pieces: number; kept: number; keptWork: number; keptPieces: number;
}, role: 'client' | 'admin'): string[] {
  const lines: string[] = [];
  const goes = [
    p.steps ? plural(p.steps, 'open step', 'open steps') : null,
    p.pieces ? plural(p.pieces, 'planned post', 'planned posts') : null,
  ].filter(Boolean) as string[];
  lines.push(goes.length
    ? `This removes the moment${goes.length > 1 ? ', ' : ' and '}${goes.join(' and ')}.`
    : 'This removes the moment. It has no open steps.');
  const done = p.kept - p.keptWork;
  if (done > 0 || p.keptPieces > 0) {
    const stays = [
      done > 0 ? plural(done, 'finished step', 'finished steps') : null,
      p.keptPieces ? plural(p.keptPieces, 'post already made or posted', 'posts already made or posted') : null,
    ].filter(Boolean) as string[];
    lines.push(`${stays.join(' and ')} ${done + p.keptPieces === 1 ? 'stays' : 'stay'} on the calendar, marked "Moment deleted".`);
  }
  if (p.keptWork > 0) {
    lines.push(`${plural(p.keptWork, 'open step has', 'open steps have')} a post that is already being made, so ${p.keptWork === 1 ? 'it stays' : 'they stay'} too. Skip ${p.keptWork === 1 ? 'it' : 'them'} if that post is not going out.`);
  }
  lines.push(role === 'admin'
    ? 'Everything removed goes to the trash in Notion, where it can be restored for 30 days.'
    : 'This cannot be undone from here. Blueprint can bring it back for 30 days.');
  return lines;
}

export function openDeleteMoment(host: MomentDeleteHost): void {
  const url = `/portal/${encodeURIComponent(host.slug)}/moment/${encodeURIComponent(host.id)}`;
  const send = async (body: Record<string, unknown>): Promise<Reply> => {
    try {
      const res = await fetch(url, {
        method: 'DELETE', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return { status: res.status, body: await res.json().catch(() => null) };
    } catch { return { status: 0, body: null }; }
  };

  openSheet('Delete this moment?', (form, close) => {
    form.dataset.momentDelete = host.id;
    const name = el('p', 'pt-sheet-note');
    name.append(el('strong', undefined, host.title));
    const says = el('div', 'pt-moment-del');
    says.appendChild(el('p', 'pt-sheet-note', 'Counting what is on it\u2026'));
    const foot = el('div', 'pt-sheet-foot hq-sheet-choices');
    const go = el('button', 'pt-btn hq-btn-del', 'Delete moment') as HTMLButtonElement;
    go.type = 'submit';
    go.disabled = true;
    const keep = el('button', 'pt-btn', 'Keep it') as HTMLButtonElement;
    keep.type = 'button';
    keep.addEventListener('click', close);
    foot.append(go, keep);
    form.append(name, says, foot);

    const say = (lines: string[], bad = false) => {
      says.replaceChildren(...lines.map((l) => el('p', `pt-sheet-note${bad ? ' pt-sheet-bad' : ''}`, l)));
    };

    let kept = 0;
    void send({ preview: true }).then((r) => {
      if (r.status !== 200 || !r.body?.ok) {
        say([r.body?.message ?? 'That moment could not be read. Check your connection and try again.'], true);
        return;
      }
      kept = Number(r.body.kept ?? 0);
      say(momentDeleteLines(r.body, host.role));
      go.disabled = false;
    });

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (go.disabled) return;
      go.disabled = true;
      keep.disabled = true;
      let steps = 0;
      let pieces = 0;
      // Enough turns for the largest campaign several times over, and
      // an end to it if the server never says it is finished.
      for (let turn = 0; turn < 12; turn++) {
        go.textContent = turn ? `Deleting\u2026 ${steps + pieces} removed` : 'Deleting\u2026';
        const r = await send(turn ? { more: true } : {});
        if (r.status !== 200 || !r.body?.ok) {
          steps += Number(r.body?.removedSteps ?? 0);
          pieces += Number(r.body?.removedPieces ?? 0);
          say([
            r.body?.message ?? 'That did not finish. Check your connection and try again.',
            steps + pieces ? `${steps + pieces} removed so far. Press Delete moment again to remove the rest.` : 'Nothing was removed.',
          ], true);
          go.textContent = 'Delete moment';
          go.disabled = false;
          keep.disabled = false;
          return;
        }
        steps += Number(r.body.removedSteps ?? 0);
        pieces += Number(r.body.removedPieces ?? 0);
        if (r.body.done) {
          close();
          host.done({ steps, pieces, kept });
          const went = [
            steps ? plural(steps, 'step', 'steps') : null,
            pieces ? plural(pieces, 'planned post', 'planned posts') : null,
          ].filter(Boolean).join(' and ');
          host.toast(went ? `Moment deleted, with ${went}` : 'Moment deleted');
          return;
        }
      }
      say(['That is taking longer than it should. Press Delete moment again to carry on.'], true);
      go.textContent = 'Delete moment';
      go.disabled = false;
      keep.disabled = false;
    });
  });
}
