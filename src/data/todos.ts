/* ──────────────────────────────────────────────────────────────
   Client to-dos: the ones somebody typed in.

   "Your to-dos" on the client's home page has always been drawn from
   the Campaign Calendar: steps the client owns. Those belong to a
   moment and a playbook. These do not. They are loose things to do,
   added by the client or by us, kept in their own Notion database
   (Client To-Dos) so that nothing that reads the calendar ever has to
   know they exist.

   This file is the rules, and only the rules: what is allowed in a
   to-do, who may change one, how they sort and how they count. Both
   screens and every route ask here, so the answer is the same on the
   server as it is on the page. Nothing in it touches Notion or the DOM.
   ────────────────────────────────────────────────────────────── */

export type TodoRole = 'client' | 'admin';
export type TodoParty = 'Client' | 'Blueprint';

export interface PortalTodo {
  id: string;
  text: string;
  done: boolean;
  /** Not happening. Never true together with done. */
  skipped: boolean;
  /** YYYY-MM-DD, or null for one that can be done anytime. */
  due: string | null;
  addedBy: TodoParty | null;
  doneBy: TodoParty | null;
  /** When it was ticked or skipped, as Notion stores it. doneBy is
   *  who did either. */
  doneAt: string | null;
  /** A moment on this client's calendar, or null. */
  momentId: string | null;
  note: string;
  /** When the row was made. The order of two with no due date. */
  created: string | null;
}

export const TODO_TEXT_MAX = 200;
export const TODO_NOTE_MAX = 1000;

/** Who a role is, in the words the database uses. */
export const todoParty = (role: TodoRole): TodoParty => (role === 'admin' ? 'Blueprint' : 'Client');

/**
 * The text of a to-do, or undefined when it is not one.
 *
 * One line: a to-do is a row in a list, so a pasted paragraph has its
 * line breaks turned into spaces. Too long is refused rather than cut,
 * because half a sentence saved as though it were the whole one is a
 * to-do nobody wrote.
 */
export function cleanTodoText(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text || text.length > TODO_TEXT_MAX) return undefined;
  return text;
}

/** The note: plain text, may be empty, keeps its line breaks. */
export function cleanTodoNote(raw: unknown): string | undefined {
  if (raw === null || raw === undefined) return '';
  if (typeof raw !== 'string') return undefined;
  const note = raw.replace(/\r\n?/g, '\n').trim();
  if (note.length > TODO_NOTE_MAX) return undefined;
  return note;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A due date: a real day, or null for none. Undefined when it is
 *  neither, which is a request to refuse. */
export function cleanTodoDue(raw: unknown): string | null | undefined {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw !== 'string' || !DAY.test(raw)) return undefined;
  const t = Date.parse(`${raw}T00:00:00Z`);
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== raw) return undefined;
  return raw;
}

/**
 * May this person change what a to-do says, or delete it?
 *
 * A client may only where they wrote it. One we added is ours to
 * reword: it is something we asked of them, and it should not be
 * possible to edit the ask into something easier. One of us may
 * change any.
 */
export function canEditTodo(todo: Pick<PortalTodo, 'addedBy'>, role: TodoRole): boolean {
  if (role === 'admin') return true;
  return todo.addedBy === 'Client';
}

/** Anyone who can see a to-do may tick it: that is what it is for. */
export const canTickTodo = (_todo: unknown, _role: TodoRole): boolean => true;

/** Off the list, one way or the other: done, or skipped. */
export const isTodoClosed = (todo: { done: boolean; skipped?: boolean }): boolean =>
  todo.done || !!todo.skipped;

/* ── order ────────────────────────────────────────────────────── */

/**
 * Where a to-do sorts among dated rows, as a number of milliseconds.
 *
 * No due date is "Anytime", and Anytime goes first: it is the one
 * thing on the list that is never not due.
 */
export function todoSortKey(todo: Pick<PortalTodo, 'due'>): number {
  if (!todo.due) return -Infinity;
  const t = Date.parse(`${todo.due}T00:00:00`);
  return Number.isFinite(t) ? t : -Infinity;
}

/** Open ones by date (Anytime first), then the done and skipped ones,
 *  newest first. Two with the same day keep the order they were added in. */
export function sortTodos<T extends PortalTodo>(todos: readonly T[]): T[] {
  const created = (t: PortalTodo) => t.created ?? '';
  return [...todos].sort((a, b) => {
    if (isTodoClosed(a) !== isTodoClosed(b)) return isTodoClosed(a) ? 1 : -1;
    if (isTodoClosed(a)) return (b.doneAt ?? '').localeCompare(a.doneAt ?? '');
    const ka = todoSortKey(a), kb = todoSortKey(b);
    if (ka !== kb) return ka < kb ? -1 : 1;
    return created(a).localeCompare(created(b));
  });
}

/* ── what the home page shows, and counts ─────────────────────── */

/** The Monday that starts the week `now` is in, and the Monday after,
 *  both at local midnight. The same week the calendar steps count in. */
export function weekOf(now: Date): { start: Date; end: Date } {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return { start, end };
}

const within = (iso: string | null, start: Date, end: Date, dayOnly: boolean): boolean => {
  if (!iso) return false;
  const d = dayOnly ? new Date(`${iso.slice(0, 10)}T00:00:00`) : new Date(iso);
  const t = d.getTime();
  return Number.isFinite(t) && t >= start.getTime() && t < end.getTime();
};

/**
 * Does this to-do count in "X of Y done this week", and as what?
 *
 * One with a due date counts in the week it is due, the way a calendar
 * step counts in the week it is dated: done or not. One with no due
 * date has no week of its own, so it counts in the week it was ticked
 * (Done At) and not at all while it is open. Otherwise an undated
 * to-do would sit in the total every week until somebody did it.
 *
 * A skipped one is in neither number, the way a skipped step is not.
 */
export function todoWeekCount(todo: PortalTodo, now: Date): { all: number; done: number } {
  if (todo.skipped) return { all: 0, done: 0 };
  const { start, end } = weekOf(now);
  if (todo.due) {
    if (!within(todo.due, start, end, true)) return { all: 0, done: 0 };
    return { all: 1, done: todo.done ? 1 : 0 };
  }
  if (todo.done && within(todo.doneAt, start, end, false)) return { all: 1, done: 1 };
  return { all: 0, done: 0 };
}

export function todosWeekTally(todos: readonly PortalTodo[], now: Date): { all: number; done: number } {
  let all = 0, done = 0;
  for (const t of todos) { const c = todoWeekCount(t, now); all += c.all; done += c.done; }
  return { all, done };
}

/**
 * Is a to-do on the home page's list?
 *
 * Every open one is: unlike a calendar step, a to-do somebody typed
 * has nowhere else to be found. A done or skipped one stays, struck through, for
 * the rest of the week that happened in, so a tap made by mistake can
 * be taken back after the Undo has gone. After that it leaves.
 */
export function showsOnHome(todo: PortalTodo, now: Date): boolean {
  if (!isTodoClosed(todo)) return true;
  const { start, end } = weekOf(now);
  // Ticked a moment ago, before the server has answered with a time.
  if (!todo.doneAt) return true;
  return within(todo.doneAt, start, end, false);
}

/* ── the request a screen sends ───────────────────────────────── */

export interface TodoPatch {
  text?: string;
  due?: string | null;
  momentId?: string | null;
  note?: string;
  done?: boolean;
  skipped?: boolean;
}

/**
 * A request body, read into what it asks for.
 *
 * Returns null when any field it names is not acceptable: a request
 * that is half right is refused whole, so nothing is ever part saved.
 * `needText` is for adding, where there is no to-do without it.
 */
export function readTodoPatch(body: Record<string, unknown>, needText: boolean): TodoPatch | null {
  const out: TodoPatch = {};
  if ('text' in body || needText) {
    const text = cleanTodoText(body.text);
    if (text === undefined) return null;
    out.text = text;
  }
  if ('due' in body) {
    const due = cleanTodoDue(body.due);
    if (due === undefined) return null;
    out.due = due;
  }
  if ('momentId' in body) {
    const m = body.momentId;
    if (m === null || m === '' || m === undefined) out.momentId = null;
    else if (typeof m === 'string' && /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(m)) out.momentId = m;
    else return null;
  }
  if ('note' in body) {
    const note = cleanTodoNote(body.note);
    if (note === undefined) return null;
    out.note = note;
  }
  if ('done' in body) {
    if (typeof body.done !== 'boolean') return null;
    out.done = body.done;
  }
  if ('skipped' in body) {
    if (typeof body.skipped !== 'boolean') return null;
    out.skipped = body.skipped;
  }
  // Done and not happening are two different answers.
  if (out.done && out.skipped) return null;
  return out;
}

/** Does a patch change what the to-do says (as against ticking it)? */
export const patchEdits = (p: TodoPatch): boolean =>
  'text' in p || 'due' in p || 'momentId' in p || 'note' in p;
