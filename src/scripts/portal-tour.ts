/* ──────────────────────────────────────────────────────────────
   The tutorial engine.

   It reads the registry (src/data/tutorial.ts), finds each step's
   element by its data-tour attribute, and draws one box beside it
   with the element lit. That is all it does to the page: it never
   clicks, saves, ticks, moves or uploads anything. Moving to another
   tab is the one thing it asks the page for, and only by changing
   the address.

   A step whose element is not on the page, or is not showing, is
   left out and not counted. Almost every part of the portal is drawn
   again after a save, so the element is looked up afresh every time
   rather than held.

   On a phone the box is a sheet along the bottom (or along the top,
   when the thing it explains is at the bottom of the screen).
   ────────────────────────────────────────────────────────────── */

import type { ClientTypeId } from '../data/client-types';
import {
  TOUR_WORDS, tourInfoSteps, tourStep, tourSteps, tourText,
  type TourAudience, type TourMode, type TourStep,
} from '../data/tutorial';
import { el, icon } from './portal-dom';

export interface TourHost {
  audience: TourAudience;
  /** The client type, for per-type steps and words. */
  type: () => ClientTypeId | null;
  /** The tab that is showing. */
  page: () => string;
  /** Every tab this person has, in order. */
  pages: () => string[];
  /** A tab's name as its own menu says it. */
  label: (page: string) => string;
  /** Show another tab. */
  go: (page: string) => void;
  /** Is this tab still fetching what it shows? Its steps are not
   *  counted until it has finished. */
  busy?: (page: string) => boolean;
  /** A tab with two sides (Content). The tutorial switches side for a
   *  step that names one, and puts the person back where they were. */
  sides?: {
    /** The side showing on this tab, or null when it has none. */
    current: (page: string) => string | null;
    has: (page: string, side: string) => boolean;
    set: (page: string, side: string) => void;
    /** The side's name as its own switch says it. */
    label: (side: string) => string;
  };
  /** Remember an event. Null means a preview: nothing is recorded. */
  record: ((event: Record<string, unknown>) => void) | null;
  /** The steps this person has already been shown. */
  seen: string[];
  /** Something short to say when there is nothing to show. */
  toast: (text: string) => void;
}

export interface Tour {
  /** The tutorial for the tab that is showing. */
  startPage: () => void;
  /** Every tab, from the first. */
  startFull: () => void;
  /** The first-time prompt. Counts as shown the moment it opens. */
  prompt: () => void;
  /** How many steps on this tab the person has never been shown. */
  unseenHere: () => number;
  /** One step on its own, with no counter and no Next. */
  showOne: (id: string) => void;
  /** Keep an "i" beside every feature flagged for one, inside this
   *  part of the page, however often it is redrawn. */
  watch: (root: HTMLElement) => void;
  active: () => boolean;
  stop: () => void;
}

const PHONE = '(max-width: 640px)';
const GAP = 12;

/** The element a step points at, if it is on the page and showing. */
function find(id: string): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${id}"]`);
  for (const n of all) {
    if (n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden') return n;
  }
  return null;
}

export function createTour(host: TourHost): Tour {
  const words = TOUR_WORDS[host.audience];
  const seen = new Set(host.seen);
  /** Shown since the last time anything was sent. */
  let fresh: string[] = [];

  let run: null | {
    mode: TourMode | 'one';
    page: string;
    list: TourStep[];
    i: number;
    back: HTMLElement | null;
    /** The side they were on when the tutorial reached a tab with
     *  two, to be put back when it leaves that tab. */
    home: { page: string; side: string } | null;
  } = null;

  let shade: HTMLElement | null = null;
  let ring: HTMLElement | null = null;
  let box: HTMLElement | null = null;
  let timer = 0;
  let waiting = 0;
  /** A change of tab the tutorial itself asked for. */
  let ours = false;

  /** A step on the side that is not showing cannot be looked for
   *  without switching to it. */
  const elsewhere = (s: TourStep): boolean => {
    if (!s.side || !host.sides) return false;
    const now = host.sides.current(s.page);
    return now !== null && now !== s.side;
  };

  /** The steps on the page as it stands, without touching it. A step
   *  on the other side counts when that side exists. This is what the
   *  "New" dot goes by. */
  const available = (page: string): TourStep[] =>
    tourSteps(host.audience, page, host.type())
      .filter((s) => (elsewhere(s) ? host.sides!.has(page, s.side!) : !!find(s.id)));

  /** The steps a walkthrough of this tab will show, both sides of it.
   *  Each side is looked at once, so the count is right from 1, and
   *  the tab is left on the side it was on. */
  function gather(page: string): TourStep[] {
    const steps = tourSteps(host.audience, page, host.type());
    const sides = host.sides;
    const start = sides?.current(page) ?? null;
    const names = [...new Set(steps.map((s) => s.side).filter((x): x is string => !!x))];
    if (!sides || start === null || !names.length) return steps.filter((s) => !!find(s.id));
    const ok = new Set<string>();
    for (const s of steps) if (!s.side && find(s.id)) ok.add(s.id);
    for (const name of names) {
      if (!sides.has(page, name)) continue;
      if (sides.current(page) !== name) sides.set(page, name);
      for (const s of steps) if (s.side === name && find(s.id)) ok.add(s.id);
    }
    if (sides.current(page) !== start) sides.set(page, start);
    return steps.filter((s) => ok.has(s.id));
  }

  /** Where they were, before the tutorial moves them. */
  function noteHome(page: string) {
    if (!run) return;
    const side = host.sides?.current(page) ?? null;
    run.home = side === null ? null : { page, side };
  }

  /** Back on the side they started on. */
  function goHome() {
    const home = run?.home;
    if (!home || !host.sides) return;
    run!.home = null;
    if (host.page() === home.page && host.sides.current(home.page) !== home.side) host.sides.set(home.page, home.side);
  }

  const send = (event: Record<string, unknown>) => { try { host.record?.(event); } catch { /* never the page's problem */ } };
  const takeFresh = (): string[] => { const out = fresh; fresh = []; return out; };

  /* ── drawing ─────────────────────────────────────────────────── */

  function build() {
    shade = el('div', 'pt-tour-shade');
    ring = el('div', 'pt-tour-ring');
    box = el('div', 'pt-tour-box');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'pt-tour-title');
    box.setAttribute('aria-describedby', 'pt-tour-body');
    box.tabIndex = -1;
    box.dataset.tourBox = '1';
    document.body.append(shade, ring, box);
    // One step on its own closes when anything else is tapped.
    shade.addEventListener('click', () => { if (run?.mode === 'one') stop(); });
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', place, { passive: true, capture: true });
    window.addEventListener('resize', place);
    window.addEventListener('hashchange', onHash);
    window.addEventListener('pagehide', onLeave);
    // The page redraws under us after any save; look again, often.
    timer = window.setInterval(tick, 350);
  }

  function teardown() {
    window.clearInterval(timer);
    window.clearTimeout(waiting);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('scroll', place, true);
    window.removeEventListener('resize', place);
    window.removeEventListener('hashchange', onHash);
    window.removeEventListener('pagehide', onLeave);
    shade?.remove(); ring?.remove(); box?.remove();
    shade = ring = box = null;
  }

  function button(cls: string, text: string, on: () => void): HTMLButtonElement {
    const b = el('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', on);
    return b;
  }

  /** What the last button says and does. */
  function ahead(): { text: string; go: () => void } {
    if (!run) return { text: 'Finish', go: stop };
    if (run.i < run.list.length - 1) return { text: 'Next', go: () => show(run!.i + 1) };
    if (run.mode === 'full') {
      const pages = host.pages();
      const next = pages[pages.indexOf(run.page) + 1];
      if (next) return { text: `Next: ${host.label(next)}`, go: () => openPage(next) };
    }
    return { text: 'Finish', go: () => end('finish') };
  }

  function show(i: number) {
    if (!run || !box) return;
    // The step's own side first: it cannot be found on the other one.
    const want = run.list[i];
    if (want?.side && host.sides && host.sides.has(want.page, want.side)
      && host.sides.current(want.page) !== want.side) host.sides.set(want.page, want.side);
    // Drop any step whose feature has gone since the count was made.
    // One on the side that is not showing is kept: it was counted
    // when that side was looked at, and is looked for again on arrival.
    run.list = run.list.filter((s, at) => at < i || elsewhere(s) || !!find(s.id));
    if (i >= run.list.length) {
      if (!run.list.length) { end('finish'); return; }
      i = run.list.length - 1;
    }
    run.i = i;
    const step = run.list[i];
    const text = tourText(step, host.type());
    if (!seen.has(step.id)) { seen.add(step.id); fresh.push(step.id); }

    box.replaceChildren();
    const head = el('div', 'pt-tour-head');
    if (run.mode !== 'one') {
      const count = el('span', 'pt-tour-count', `${i + 1}/${run.list.length}`);
      count.setAttribute('aria-label', `Step ${i + 1} of ${run.list.length}`);
      count.dataset.tourCount = '1';
      head.appendChild(count);
    }
    // Which side of the tab this step is on, so the switch that just
    // happened behind the box is not a surprise.
    if (step.side && host.sides) {
      const side = el('span', 'pt-tour-side', host.sides.label(step.side));
      side.dataset.tourSide = step.side;
      head.appendChild(side);
    }
    head.appendChild(el('span', 'pt-tour-spacer'));
    const x = button('pt-tour-x', '', () => end('exit'));
    x.setAttribute('aria-label', 'Close the tutorial');
    x.dataset.tourClose = '1';
    x.appendChild(icon('close'));
    head.appendChild(x);

    const title = el('h2', 'pt-tour-title', text.title);
    title.id = 'pt-tour-title';
    const body = el('p', 'pt-tour-body', text.body);
    body.id = 'pt-tour-body';
    box.append(head, title, body);

    if (run.mode !== 'one') {
      const foot = el('div', 'pt-tour-foot');
      const back = button('pt-btn pt-tour-back', 'Back', () => show(run!.i - 1));
      back.dataset.tourBack = '1';
      back.disabled = i === 0;
      const next = ahead();
      const go = button('pt-btn pt-btn-primary pt-tour-next', next.text, next.go);
      go.dataset.tourNext = '1';
      foot.append(back, go);
      box.appendChild(foot);
    }

    bring(step.id);
    place();
    // Focus goes to the box itself so a screen reader says the new
    // title and words, not just "Next, button" again.
    box.focus({ preventScroll: true });
  }

  /** Scroll a step's element to where it can be seen beside the box. */
  function bring(id: string) {
    const target = find(id);
    if (!target || !box) return;
    const fixed = isFixed(target);
    if (fixed) return;
    // An "i" was tapped beside it: it is already where they are
    // looking, so the page stays put unless the sheet would cover it.
    if (run?.mode === 'one') {
      if (!window.matchMedia(PHONE).matches) return;
      const at = target.getBoundingClientRect();
      const room = window.innerHeight - box.offsetHeight - GAP;
      if (at.top > room - 44 || at.top < topbar()) window.scrollBy(0, at.top - (topbar() + GAP));
      return;
    }
    target.scrollIntoView({ block: 'center', inline: 'center', behavior: 'auto' });
    if (!window.matchMedia(PHONE).matches) return;
    // On a phone the sheet covers the bottom of the screen: the
    // element belongs in what is left above it.
    const top = topbar() + GAP;
    const room = window.innerHeight - box.offsetHeight - GAP;
    const r = target.getBoundingClientRect();
    if (r.height > room - top || r.top < top) window.scrollBy(0, r.top - top);
    else if (r.bottom > room) window.scrollBy(0, r.bottom - room);
  }

  const topbar = (): number =>
    (document.querySelector<HTMLElement>('.pt-topbar')?.getBoundingClientRect().bottom ?? 0);

  function isFixed(n: HTMLElement): boolean {
    for (let at: HTMLElement | null = n; at && at !== document.body; at = at.parentElement) {
      const pos = getComputedStyle(at).position;
      if (pos === 'fixed' || pos === 'sticky') return true;
    }
    return false;
  }

  /** Put the ring on the element and the box beside it. */
  function place() {
    if (!run || !box || !ring) return;
    const step = run.list[run.i];
    const target = step ? find(step.id) : null;
    if (!target) { ring.hidden = true; return; }
    ring.hidden = false;
    const r = target.getBoundingClientRect();
    const pad = 6;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // The ring never runs off the screen, so its edge is always seen.
    const left = Math.max(2, r.left - pad);
    const top = Math.max(2, r.top - pad);
    const right = Math.min(vw - 2, r.right + pad);
    const bottom = Math.min(vh - 2, r.bottom + pad);
    ring.style.left = `${left}px`;
    ring.style.top = `${top}px`;
    ring.style.width = `${Math.max(0, right - left)}px`;
    ring.style.height = `${Math.max(0, bottom - top)}px`;

    if (window.matchMedia(PHONE).matches) {
      // A sheet. At the bottom, unless that is where the element is.
      box.style.left = box.style.top = box.style.right = box.style.bottom = '';
      const low = r.bottom > vh - box.offsetHeight - GAP && r.top > vh / 2;
      box.classList.toggle('pt-tour-box-top', low);
      return;
    }
    box.classList.remove('pt-tour-box-top');
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    let x = Math.min(Math.max(GAP, r.left), vw - w - GAP);
    let y: number;
    if (bottom + GAP + h <= vh - GAP) y = bottom + GAP;
    else if (top - GAP - h >= GAP) y = top - GAP - h;
    else if (right + GAP + w <= vw - GAP) { x = right + GAP; y = Math.min(Math.max(GAP, r.top), vh - h - GAP); }
    else if (left - GAP - w >= GAP) { x = left - GAP - w; y = Math.min(Math.max(GAP, r.top), vh - h - GAP); }
    // Bigger than the screen in every direction (the calendar grid):
    // the box sits in the corner, over the thing it describes.
    else { x = vw - w - GAP * 2; y = vh - h - GAP * 2; }
    box.style.left = `${x}px`;
    box.style.top = `${y}px`;
    box.style.right = box.style.bottom = 'auto';
  }

  /** The page was redrawn, or the step's element went away. */
  function tick() {
    if (!run || waiting) return;
    const step = run.list[run.i];
    if (step && !find(step.id)) { show(run.i); return; }
    place();
  }

  /* ── keys ────────────────────────────────────────────────────── */

  function onKey(ev: KeyboardEvent) {
    if (!box) return;
    if (ev.key === 'Escape') {
      ev.preventDefault(); ev.stopPropagation();
      end('exit');
      return;
    }
    if (!run || run.mode === 'one') return;
    if (ev.key === 'ArrowRight') { ev.preventDefault(); ahead().go(); return; }
    if (ev.key === 'ArrowLeft') { ev.preventDefault(); if (run.i > 0) show(run.i - 1); return; }
    if (ev.key === 'Tab') {
      // Focus stays in the box: the page behind it is not to be used.
      const stops = Array.from(box.querySelectorAll<HTMLElement>('button:not([disabled])'));
      if (!stops.length) return;
      const first = stops[0];
      const last = stops[stops.length - 1];
      const at = document.activeElement;
      if (ev.shiftKey && (at === first || at === box)) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && at === last) { ev.preventDefault(); first.focus(); }
      else if (!box.contains(at)) { ev.preventDefault(); first.focus(); }
    }
  }

  /** They went somewhere else themselves (the back button). */
  function onHash() {
    if (ours) { ours = false; return; }
    if (run) end('exit');
  }

  /** The tab was closed in the middle of it. */
  function onLeave() {
    if (run && run.mode !== 'one') report('exit');
    goHome();
  }

  /* ── starting, moving on, stopping ───────────────────────────── */

  function report(kind: 'exit' | 'finish') {
    if (!run || run.mode === 'one') {
      const more = takeFresh();
      if (more.length) send({ event: 'seen', seen: more });
      return;
    }
    const step = run.list[run.i];
    send({
      event: kind, mode: run.mode, page: run.page, seen: takeFresh(),
      ...(kind === 'exit' && step ? { step: step.id, n: run.i + 1, of: run.list.length } : {}),
    });
  }

  function end(kind: 'exit' | 'finish') {
    if (!run) { teardown(); return; }
    report(kind);
    goHome();
    const back = run.back;
    run = null;
    teardown();
    back?.focus?.({ preventScroll: true });
  }

  function stop() { if (run) end('exit'); else teardown(); }

  function begin(mode: TourMode | 'one', page: string, list: TourStep[]) {
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (run) end('exit');
    run = { mode, page, list, i: 0, back, home: null };
    noteHome(page);
    build();
    if (mode !== 'one') send({ event: 'start', mode, page });
    show(0);
  }

  function startPage() {
    const page = host.page();
    const list = gather(page);
    if (!list.length) { host.toast(words.none); return; }
    begin('page', page, list);
  }

  function startFull() {
    const first = host.pages()[0];
    if (!first) return;
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (run) end('exit');
    run = { mode: 'full', page: first, list: [], i: 0, back, home: null };
    build();
    send({ event: 'start', mode: 'full', page: first });
    openPage(first);
  }

  /** Go to a tab and wait for it to be drawn. Some tabs fetch what
   *  they show the first time they are opened, so the steps are
   *  counted only once the count has stopped changing. A tab with
   *  nothing to explain is passed over. */
  function openPage(page: string) {
    if (!run || !box || !ring) return;
    goHome();
    run.page = page;
    run.list = [];
    box.hidden = true;
    ring.hidden = true;
    if (host.page() !== page) { ours = true; host.go(page); }
    let tries = 0;
    let before = -1;
    let same = 0;
    const look = () => {
      if (!run) return;
      const list = available(page);
      const busy = host.busy?.(page) ?? false;
      tries++;
      same = !busy && list.length === before ? same + 1 : 0;
      // Three looks in a row with the same answer, and nothing still
      // loading: that is the page as it is going to be.
      if (same >= 3 || tries > 50) {
        waiting = 0;
        // Now that the tab is drawn: both of its sides, counted once.
        noteHome(page);
        const all = gather(page);
        list.length = 0;
        list.push(...all);
        if (!list.length) {
          const pages = host.pages();
          const next = pages[pages.indexOf(page) + 1];
          if (next) openPage(next); else end('finish');
          return;
        }
        run.list = list;
        box!.hidden = false;
        show(0);
        return;
      }
      before = list.length;
      waiting = window.setTimeout(look, 180);
    };
    waiting = window.setTimeout(look, 120);
  }

  function showOne(id: string) {
    const step = tourStep(host.audience, id);
    if (!step || !find(id)) return;
    begin('one', host.page(), [step]);
  }

  /* ── the "i" beside a feature ────────────────────────────────── */

  const SLOT = 'h1, h2, h3';
  const inControl = (n: Element): boolean => !!n.closest('a, button, summary');

  /** Where a feature's icon goes: a place marked for it, else the
   *  feature's own heading. Never inside a link or a button. */
  function slotOf(anchor: HTMLElement): HTMLElement | null {
    const marked = anchor.querySelector<HTMLElement>('[data-tour-info]');
    if (marked) return marked;
    for (const h of anchor.querySelectorAll<HTMLElement>(SLOT)) if (!inControl(h)) return h;
    return null;
  }

  function decorate(root: HTMLElement) {
    for (const step of tourInfoSteps(host.audience, host.type())) {
      for (const anchor of root.querySelectorAll<HTMLElement>(`[data-tour="${step.id}"]`)) {
        const slot = slotOf(anchor);
        if (!slot || slot.querySelector('.pt-tour-i')) continue;
        const b = el('button', 'pt-tour-i');
        b.type = 'button';
        b.dataset.tourI = step.id;
        b.setAttribute('aria-label', `About: ${tourText(step, host.type()).title}`);
        b.appendChild(icon('info'));
        b.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          showOne(step.id);
        });
        slot.appendChild(b);
      }
    }
  }

  function watch(root: HTMLElement) {
    let queued = false;
    const run = () => { queued = false; decorate(root); };
    // Nearly every part of the portal is drawn again after a save, so
    // the icons are put back whenever the page changes under them.
    new MutationObserver(() => {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(run);
    }).observe(root, { childList: true, subtree: true });
    decorate(root);
  }

  function unseenHere(): number {
    return available(host.page()).filter((s) => !seen.has(s.id)).length;
  }

  /* ── the first-time prompt ───────────────────────────────────── */

  function prompt() {
    if (run || document.querySelector('[data-tour-prompt]')) return;
    send({ event: 'prompted' });
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const veil = el('div', 'pt-tour-veil');
    const card = el('div', 'pt-tour-box pt-tour-prompt');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'pt-tour-ptitle');
    card.setAttribute('aria-describedby', 'pt-tour-pbody');
    card.dataset.tourPrompt = '1';
    card.tabIndex = -1;
    const title = el('h2', 'pt-tour-title', words.promptTitle);
    title.id = 'pt-tour-ptitle';
    const body = el('p', 'pt-tour-body', words.promptBody);
    body.id = 'pt-tour-pbody';
    const close = (then?: () => void) => {
      document.removeEventListener('keydown', key, true);
      veil.remove(); card.remove();
      back?.focus?.({ preventScroll: true });
      then?.();
    };
    const later = button('pt-btn', words.later, () => close());
    later.dataset.tourLater = '1';
    const start = button('pt-btn pt-btn-primary', words.start, () => close(startFull));
    start.dataset.tourStart = '1';
    const foot = el('div', 'pt-tour-foot');
    foot.append(later, start);
    card.append(title, body, foot);
    const key = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); return; }
      if (ev.key !== 'Tab') return;
      const at = document.activeElement;
      if (ev.shiftKey && (at === later || at === card)) { ev.preventDefault(); start.focus(); }
      else if (!ev.shiftKey && at === start) { ev.preventDefault(); later.focus(); }
      else if (!card.contains(at)) { ev.preventDefault(); later.focus(); }
    };
    document.addEventListener('keydown', key, true);
    document.body.append(veil, card);
    card.focus({ preventScroll: true });
  }

  return { startPage, startFull, prompt, unseenHere, showOne, watch, active: () => !!run, stop };
}
