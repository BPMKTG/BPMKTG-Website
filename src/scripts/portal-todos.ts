/* ──────────────────────────────────────────────────────────────
   Added to-dos, on screen: the rows, the tick, the add and edit sheet.

   One module for the client's home page and for a client's page in HQ,
   so a to-do looks and behaves the same from both sides. The rules it
   follows are in src/data/todos.ts and the server checks every one of
   them again; nothing here is a guard.

   Every change shows at once and is then written. If the write fails
   the change is taken back and the person is told, so the list on
   screen is never something the server does not have.

   Text and notes are plain text. They are only ever set as
   textContent, never as HTML.
   ────────────────────────────────────────────────────────────── */

import {
  TODO_NOTE_MAX, TODO_TEXT_MAX,
  canEditTodo, cleanTodoText, isTodoClosed, showsOnHome, sortTodos, todoParty, todosWeekTally,
  type PortalTodo, type TodoPatch, type TodoRole,
} from '../data/todos';
import { MONTHS, el, icon } from './portal-dom';
import { openSheet, sheetField } from './portal-sheet';

export interface TodoMomentRef {
  id: string;
  title: string;
  /** YYYY-MM-DD, or null. */
  date: string | null;
  kind: 'show' | 'release' | 'moment';
}

export interface TodosHost {
  /** Whose to-dos: the slug the endpoints are addressed with. */
  slug: () => string;
  role: () => TodoRole;
  /** Every moment on this client's calendar. Past ones too, so a to-do
   *  linked to one still shows its tag; the picker offers only those
   *  still to come. */
  moments: () => TodoMomentRef[];
  toast: (text: string, bad?: boolean) => void;
  /** A toast with a way back. Without one, a tick just ticks. */
  undoToast?: (text: string, undo: () => void) => void;
  /** Something changed: draw again from list(). */
  changed: () => void;
}

export interface Todos {
  /** Replace the list, from a payload or a reload. */
  set: (todos: readonly PortalTodo[] | undefined) => void;
  /** Read the list from the server. For a screen with no payload. */
  load: () => Promise<boolean>;
  all: () => PortalTodo[];
  /** The ones the home page's card shows, in order. */
  onHome: (now?: Date) => PortalTodo[];
  tally: (now?: Date) => { all: number; done: number };
  row: (todo: PortalTodo) => HTMLLIElement;
  addButton: () => HTMLButtonElement;
  /** The add sheet. With a day, the due date starts on it: the
   *  calendar's "+" on that day. */
  openAdd: (due?: string) => void;
  /** The tick box alone, for a chip on the calendar. */
  box: (todo: PortalTodo) => HTMLButtonElement;
  /** Open one: to edit where this person may, to read where not. */
  open: (todo: PortalTodo) => void;
  /** May this person change its date? */
  canMove: (todo: PortalTodo) => boolean;
  /** Put it on another day: a drag on the calendar. */
  move: (todo: PortalTodo, due: string) => Promise<boolean>;
}

const norm = (id: string) => id.replace(/-/g, '').toLowerCase();
const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const FAILED = 'That did not save. Check your connection and try again.';

export function createTodos(host: TodosHost): Todos {
  let LIST: PortalTodo[] = [];
  /** Rows whose first write has not come back. They have no real id
   *  yet, so they cannot be ticked or opened. */
  const PENDING = new Set<string>();
  let SEQ = 0;

  const base = () => `/portal/${encodeURIComponent(host.slug())}/todos`;

  /* ── writes, one at a time ──────────────────────────────────── */

  // Notion refuses the second of two writes to one page that overlap,
  // and a tick straight after a save is exactly that.
  let WRITES: Promise<unknown> = Promise.resolve();
  function inTurn<T>(job: () => Promise<T>): Promise<T> {
    const next = WRITES.then(job, job);
    WRITES = next.catch(() => undefined);
    return next;
  }

  type Reply = { ok?: boolean; todo?: PortalTodo; todos?: PortalTodo[]; id?: string } | null;

  function send(method: 'POST' | 'PATCH' | 'DELETE', path: string, body: unknown): Promise<Reply> {
    return inTurn(async () => {
      try {
        const res = await fetch(base() + path, {
          method,
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(body ?? {}),
        });
        if (!res.ok) return null;
        const json = (await res.json().catch(() => null)) as Reply;
        return json && json.ok ? json : null;
      } catch {
        return null;
      }
    });
  }

  const put = (todo: PortalTodo) => {
    const i = LIST.findIndex((t) => t.id === todo.id);
    if (i < 0) LIST.push(todo); else LIST[i] = todo;
  };
  const drop = (id: string) => { LIST = LIST.filter((t) => t.id !== id); };

  /* ── the three writes ───────────────────────────────────────── */

  async function add(patch: TodoPatch): Promise<void> {
    const temp = `new-${++SEQ}`;
    const draft: PortalTodo = {
      id: temp,
      text: patch.text ?? '',
      done: false,
      skipped: false,
      due: patch.due ?? null,
      addedBy: todoParty(host.role()),
      doneBy: null,
      doneAt: null,
      momentId: patch.momentId ?? null,
      note: patch.note ?? '',
      created: new Date().toISOString(),
    };
    PENDING.add(temp);
    put(draft);
    host.changed();

    const reply = await send('POST', '', patch);
    PENDING.delete(temp);
    drop(temp);
    if (!reply?.todo) {
      host.changed();
      host.toast('That to-do did not save. Check your connection and try again.', true);
      return;
    }
    put(reply.todo);
    host.changed();
    host.toast('Added to your to-dos'.replace('your ', host.role() === 'admin' ? 'their ' : 'your '));
  }

  async function change(todo: PortalTodo, patch: TodoPatch, said?: string): Promise<boolean> {
    const before = { ...todo };
    const next: PortalTodo = { ...todo, ...patch } as PortalTodo;
    if (patch.done) next.skipped = false;
    if (patch.skipped) next.done = false;
    if (patch.done !== undefined || patch.skipped !== undefined) {
      const closed = isTodoClosed(next);
      next.doneBy = closed ? todoParty(host.role()) : null;
      next.doneAt = closed ? new Date().toISOString() : null;
    }
    put(next);
    host.changed();

    const reply = await send('PATCH', `/${encodeURIComponent(todo.id)}`, patch);
    if (!reply?.todo) {
      put(before);
      host.changed();
      host.toast(FAILED, true);
      return false;
    }
    put(reply.todo);
    host.changed();
    if (said) host.toast(said);
    return true;
  }

  async function remove(todo: PortalTodo): Promise<void> {
    const at = LIST.findIndex((t) => t.id === todo.id);
    drop(todo.id);
    host.changed();
    const reply = await send('DELETE', `/${encodeURIComponent(todo.id)}`, {});
    if (!reply) {
      LIST.splice(at < 0 ? LIST.length : at, 0, todo);
      host.changed();
      host.toast('That to-do was not deleted. Check your connection and try again.', true);
      return;
    }
    host.toast('To-do deleted');
  }

  function toggle(todo: PortalTodo, edits: TodoPatch = {}): void {
    if (PENDING.has(todo.id)) return;
    const done = !todo.done;
    const wasSkipped = todo.skipped;
    void change(todo, { ...edits, done }).then((ok) => {
      if (!ok || !host.undoToast) return;
      host.undoToast(done ? 'Ticked off' : 'Back on your list', () => {
        const now = LIST.find((t) => t.id === todo.id);
        if (now && now.done === done) void change(now, wasSkipped ? { skipped: true } : { done: !done });
      });
    });
  }

  /** Not happening, or back on the list. Edits typed in the same sheet
   *  go with it, so nothing typed is lost. */
  function setSkipped(todo: PortalTodo, skipped: boolean, edits: TodoPatch = {}): void {
    if (PENDING.has(todo.id)) return;
    const wasDone = todo.done;
    void change(todo, { ...edits, skipped }).then((ok) => {
      if (!ok) return;
      const said = skipped ? 'Marked as skipped' : 'Back on the list';
      if (!host.undoToast) { host.toast(said); return; }
      host.undoToast(said, () => {
        const now = LIST.find((t) => t.id === todo.id);
        if (now && now.skipped === skipped) void change(now, wasDone ? { done: true } : { skipped: !skipped });
      });
    });
  }

  function skipButton(todo: PortalTodo, run: (skipped: boolean) => void): HTMLButtonElement {
    const b = el('button', 'pt-btn', todo.skipped ? 'Put back on the list' : 'Mark as skipped') as HTMLButtonElement;
    b.type = 'button';
    b.dataset.todoSkip = '';
    b.addEventListener('click', () => run(!todo.skipped));
    return b;
  }

  /* ── a row ──────────────────────────────────────────────────── */

  const momentOf = (id: string | null): TodoMomentRef | null => {
    if (!id) return null;
    const want = norm(id);
    return host.moments().find((m) => norm(m.id) === want) ?? null;
  };

  function box(todo: PortalTodo): HTMLButtonElement {
    const b = el('button', 'pt-check' + (todo.done ? ' pt-check-on' : ''));
    b.type = 'button';
    b.setAttribute('role', 'checkbox');
    b.setAttribute('aria-checked', String(todo.done));
    b.setAttribute('aria-label', `${todo.text}: ${todo.done ? 'done' : todo.skipped ? 'skipped' : 'not done'}`);
    b.disabled = PENDING.has(todo.id);
    const mark = el('span', 'pt-check-mark');
    mark.appendChild(icon('check'));
    b.appendChild(mark);
    b.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      toggle(todo);
    });
    return b;
  }

  /** The same row the calendar's to-dos are drawn as: a box, a date, a
   *  title with its To-do tag, and the moment it belongs to. */
  function row(todo: PortalTodo): HTMLLIElement {
    const li = el('li');
    const btn = el('button', 'pt-row');
    btn.type = 'button';
    btn.dataset.todoId = todo.id;
    btn.disabled = PENDING.has(todo.id);
    btn.addEventListener('click', () => openEdit(todo));

    btn.appendChild(el('span', 'pt-kind pt-kind-todo'));

    const chip = el('span', 'pt-datechip');
    const d = todo.due ? new Date(`${todo.due}T00:00:00`) : null;
    if (d && Number.isFinite(d.getTime())) {
      chip.append(
        el('span', 'pt-datechip-m', MONTHS[d.getMonth()].slice(0, 3)),
        el('span', 'pt-datechip-d pt-num', String(d.getDate())),
      );
    } else {
      // Two lines, like a month over a day, so the chip is the size of
      // the dated ones beside it at any width.
      chip.classList.add('pt-datechip-any');
      chip.setAttribute('aria-label', 'Anytime');
      chip.append(el('span', 'pt-datechip-m', 'Any'), el('span', 'pt-datechip-m', 'time'));
    }
    btn.appendChild(chip);

    const main = el('span', 'pt-row-main');
    const title = el('span', 'pt-row-title');
    title.appendChild(el('span', undefined, todo.text));
    title.appendChild(el('span', 'pt-tag pt-tag-todo', 'To-do'));
    main.appendChild(title);

    const meta = el('span', 'pt-row-meta');
    const m = momentOf(todo.momentId);
    if (m) meta.appendChild(el('span', `pt-row-moment pt-mk-${m.kind}`, m.title));
    const admin = host.role() === 'admin';
    const bits: string[] = [];
    if (admin && todo.addedBy) bits.push(todo.addedBy === 'Client' ? 'Added by the client' : 'Added by Blueprint');
    if (todo.done) {
      bits.push(admin && todo.doneBy
        ? (todo.doneBy === 'Client' ? 'Done by the client' : 'Done by Blueprint')
        : 'Done');
    }
    if (todo.skipped) {
      bits.push(admin && todo.doneBy
        ? (todo.doneBy === 'Client' ? 'Skipped by the client' : 'Skipped by Blueprint')
        : 'Skipped');
    }
    if (PENDING.has(todo.id)) bits.push('Saving…');
    for (const b of bits) meta.appendChild(el('span', undefined, b));
    const note = todo.note.split('\n')[0].trim();
    if (note) meta.appendChild(el('span', 'pt-todo-note', note));
    if (meta.childNodes.length) main.appendChild(meta);
    btn.appendChild(main);

    const chev = el('span', 'pt-row-chev');
    chev.appendChild(icon('chev'));
    btn.appendChild(chev);

    const wrap = el('div', 'pt-row-wrap pt-row-wrap-check' + (isTodoClosed(todo) ? ' pt-row-wrap-done' : ''));
    wrap.append(box(todo), btn);
    li.appendChild(wrap);
    return li;
  }

  /* ── the sheet: add, edit, or read ──────────────────────────── */

  function fields(form: HTMLFormElement, todo: PortalTodo | null, startDue = '') {
    const text = el('input', 'pt-input') as HTMLInputElement;
    text.type = 'text';
    text.maxLength = TODO_TEXT_MAX;
    text.required = true;
    text.autocomplete = 'off';
    text.placeholder = 'What needs doing?';
    text.value = todo?.text ?? '';
    const textWrap = sheetField('To-do', text);
    const count = el('span', 'pt-todo-count');
    const recount = () => {
      const left = TODO_TEXT_MAX - text.value.length;
      count.textContent = left <= 40 ? `${left} left` : '';
    };
    text.addEventListener('input', recount);
    recount();
    textWrap.appendChild(count);
    form.appendChild(textWrap);

    const due = el('input', 'pt-input') as HTMLInputElement;
    due.type = 'date';
    due.value = todo?.due ?? startDue;
    const dueWrap = sheetField('Due date', due);
    dueWrap.appendChild(el('p', 'pt-sheet-note', 'Optional. With no date it sits at the top as Anytime.'));
    form.appendChild(dueWrap);

    const pick = el('select', 'pt-select pt-select-wide') as HTMLSelectElement;
    pick.appendChild(new Option('No moment', ''));
    const today = isoDay(new Date());
    const linked = todo?.momentId ? norm(todo.momentId) : '';
    const offered = host.moments()
      .filter((m) => norm(m.id) === linked || !m.date || m.date.slice(0, 10) >= today)
      .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'));
    for (const m of offered) {
      const d = m.date ? new Date(`${m.date.slice(0, 10)}T00:00:00`) : null;
      const when = d && Number.isFinite(d.getTime())
        ? ` · ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}` : '';
      const o = new Option(`${m.title}${when}`, m.id);
      if (norm(m.id) === linked) o.selected = true;
      pick.appendChild(o);
    }
    const pickWrap = sheetField('Moment', pick);
    if (offered.length) form.appendChild(pickWrap);

    const note = el('textarea', 'pt-input pt-textarea') as HTMLTextAreaElement;
    note.rows = 3;
    note.maxLength = TODO_NOTE_MAX;
    note.placeholder = 'Anything worth remembering about it';
    note.value = todo?.note ?? '';
    form.appendChild(sheetField('Note', note));

    return {
      text,
      read: (): TodoPatch | null => {
        const clean = cleanTodoText(text.value);
        if (clean === undefined) return null;
        return {
          text: clean,
          due: due.value || null,
          momentId: offered.length ? (pick.value || null) : (todo?.momentId ?? null),
          note: note.value.replace(/\r\n?/g, '\n').trim(),
        };
      },
    };
  }

  function openAdd(startDue = ''): void {
    openSheet('Add a to-do', (form, close) => {
      const f = fields(form, null, startDue);
      const foot = el('div', 'pt-sheet-foot');
      const save = el('button', 'pt-btn pt-btn-primary', 'Add to-do') as HTMLButtonElement;
      save.type = 'submit';
      foot.appendChild(save);
      form.appendChild(foot);
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const patch = f.read();
        if (!patch) { f.text.focus(); return; }
        close();
        void add(patch);
      });
    });
  }

  function openEdit(todo: PortalTodo): void {
    if (PENDING.has(todo.id)) return;
    // One we added, opened by the client: theirs to do, ours to word.
    if (!canEditTodo(todo, host.role())) { openRead(todo); return; }

    openSheet('Edit to-do', (form, close) => {
      const f = fields(form, todo);
      const foot = el('div', 'pt-sheet-foot');
      const del = el('button', 'pt-btn pt-todo-del', 'Delete') as HTMLButtonElement;
      del.type = 'button';
      const save = el('button', 'pt-btn pt-btn-primary', 'Save') as HTMLButtonElement;
      save.type = 'submit';
      foot.append(del, save);

      // Beside each other, above Save: the two ways to take it off the
      // list. What was typed goes with either one.
      const close_ = el('div', 'pt-sheet-foot pt-todo-close');
      const closeWith = (go: (edits: TodoPatch) => void) => {
        const edits = diff();
        if (!edits) { f.text.focus(); return; }
        close();
        go(edits);
      };
      const tick = el('button', 'pt-btn', todo.done ? 'Mark as not done' : 'Mark as done') as HTMLButtonElement;
      tick.type = 'button';
      tick.addEventListener('click', () => closeWith((edits) => toggle(todo, edits)));
      close_.append(tick, skipButton(todo, (skipped) => closeWith((edits) => setSkipped(todo, skipped, edits))));
      form.append(close_, foot);

      // Deleting takes a second tap on the same button, which now says
      // what it will do. No dialog on top of a dialog.
      let armed = false;
      del.addEventListener('click', () => {
        if (!armed) {
          armed = true;
          del.textContent = 'Tap again to delete';
          del.classList.add('pt-todo-del-armed');
          window.setTimeout(() => {
            armed = false;
            del.textContent = 'Delete';
            del.classList.remove('pt-todo-del-armed');
          }, 4000);
          return;
        }
        close();
        void remove(todo);
      });

      // Only what changed is sent, so a save that changed nothing
      // writes nothing. Null when what is typed is not a to-do.
      function diff(): TodoPatch | null {
        const patch = f.read();
        if (!patch) return null;
        const sent: TodoPatch = {};
        if (patch.text !== todo.text) sent.text = patch.text;
        if ((patch.due ?? null) !== (todo.due ?? null)) sent.due = patch.due ?? null;
        if (norm(patch.momentId ?? '') !== norm(todo.momentId ?? '')) sent.momentId = patch.momentId ?? null;
        if ((patch.note ?? '') !== todo.note) sent.note = patch.note ?? '';
        return sent;
      }

      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const sent = diff();
        if (!sent) { f.text.focus(); return; }
        close();
        if (Object.keys(sent).length) void change(todo, sent, 'Saved');
      });
    });
  }

  function openRead(todo: PortalTodo): void {
    openSheet('To-do', (form, close) => {
      form.appendChild(el('p', 'pt-todo-read', todo.text));
      const facts: string[] = [];
      if (todo.due) {
        const d = new Date(`${todo.due}T00:00:00`);
        if (Number.isFinite(d.getTime())) facts.push(`Due ${MONTHS[d.getMonth()]} ${d.getDate()}`);
      } else {
        facts.push('Anytime');
      }
      const m = momentOf(todo.momentId);
      if (m) facts.push(m.title);
      form.appendChild(el('p', 'pt-sheet-note', facts.join(' · ')));
      if (todo.note) form.appendChild(el('p', 'pt-todo-read-note', todo.note));
      form.appendChild(el('p', 'pt-sheet-note',
        'Blueprint added this one, so only Blueprint can change or delete it. You can mark it as done or skipped.'));
      const foot = el('div', 'pt-sheet-foot');
      const tick = el('button', 'pt-btn pt-btn-primary', todo.done ? 'Mark as not done' : 'Mark as done') as HTMLButtonElement;
      tick.type = 'submit';
      foot.append(tick, skipButton(todo, (skipped) => { close(); setSkipped(todo, skipped); }));
      form.appendChild(foot);
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        close();
        toggle(todo);
      });
    });
  }

  function addButton(): HTMLButtonElement {
    const b = el('button', 'pt-btn pt-btn-sm pt-todo-add') as HTMLButtonElement;
    b.type = 'button';
    b.appendChild(icon('plus'));
    b.appendChild(el('span', undefined, 'Add a to-do'));
    b.addEventListener('click', () => openAdd());
    return b;
  }

  return {
    set: (todos) => { LIST = [...(todos ?? [])]; PENDING.clear(); },
    load: async () => {
      try {
        const res = await fetch(base(), { credentials: 'same-origin', headers: { Accept: 'application/json' } });
        if (!res.ok) return false;
        const json = (await res.json().catch(() => null)) as Reply;
        if (!json?.ok || !Array.isArray(json.todos)) return false;
        LIST = json.todos;
        PENDING.clear();
        return true;
      } catch {
        return false;
      }
    },
    all: () => sortTodos(LIST),
    onHome: (now = new Date()) => sortTodos(LIST.filter((t) => showsOnHome(t, now))),
    tally: (now = new Date()) => todosWeekTally(LIST, now),
    row,
    addButton,
    openAdd,
    box,
    open: openEdit,
    canMove: (todo) => !PENDING.has(todo.id) && canEditTodo(todo, host.role()),
    move: (todo, due) => {
      if (PENDING.has(todo.id) || !canEditTodo(todo, host.role())) return Promise.resolve(false);
      if (todo.due === due) return Promise.resolve(true);
      return change(todo, { due }, 'Moved');
    },
  };
}
