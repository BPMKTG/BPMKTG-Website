/* ──────────────────────────────────────────────────────────────
   Text on a card that one of us can change where it stands.

   Click it, type, Save or Cancel. Used in HQ's card panel for a
   card's title, its Brief and its Notes. What it shows changes at
   once; the caller writes it and says whether that worked, and puts
   the old text back if it did not.

   Everything is set as textContent. Nothing here builds HTML from
   what somebody typed.
   ────────────────────────────────────────────────────────────── */

import { fedLine, type FedPiece } from '../data/card-edit';
import { el, icon } from './portal-dom';

export interface EditableOptions {
  /** The heading over it: "Notes (internal)". */
  label: string;
  value: string;
  /** What the empty state offers: "Add notes". */
  addLabel: string;
  /** One line (a title) or many (a brief, a note). */
  lines?: number;
  maxLength: number;
  placeholder?: string;
  /** A title cannot be saved empty; a note can, which clears it. */
  required?: boolean;
  /** Write it. The text is already trimmed and already different. */
  save: (text: string) => void;
}

/** Line endings made one kind, and the trailing space of each line
 *  dropped, the same way the server stores it. */
const tidy = (raw: string, oneLine: boolean): string => (oneLine
  ? raw.replace(/\s+/g, ' ').trim()
  : raw.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim());

export function editableText(opts: EditableOptions): HTMLElement {
  const oneLine = !opts.lines || opts.lines <= 1;
  const box = el('div', 'pt-edit');
  box.appendChild(el('h3', 'pt-edit-label', opts.label));
  const slot = el('div', 'pt-edit-slot');
  box.appendChild(slot);

  const read = () => {
    slot.replaceChildren();
    const b = el('button', 'pt-edit-read' + (opts.value ? '' : ' pt-edit-empty')) as HTMLButtonElement;
    b.type = 'button';
    if (opts.value) {
      b.appendChild(el('span', 'pt-edit-text', opts.value));
      b.setAttribute('aria-label', `${opts.label}. Edit`);
      const pen = el('span', 'pt-edit-pen');
      pen.appendChild(icon('edit'));
      b.appendChild(pen);
    } else {
      b.appendChild(icon('plus'));
      b.appendChild(el('span', undefined, opts.addLabel));
    }
    b.addEventListener('click', write);
    slot.appendChild(b);
  };

  const write = () => {
    slot.replaceChildren();
    const field = (oneLine ? el('input', 'pt-input') : el('textarea', 'pt-input pt-textarea')) as
      HTMLInputElement | HTMLTextAreaElement;
    if (oneLine) (field as HTMLInputElement).type = 'text';
    else (field as HTMLTextAreaElement).rows = Math.min(14, Math.max(opts.lines ?? 4, opts.value.split('\n').length + 1));
    field.maxLength = opts.maxLength;
    field.value = opts.value;
    field.setAttribute('aria-label', opts.label);
    if (opts.placeholder) field.placeholder = opts.placeholder;

    const bar = el('div', 'pt-edit-bar');
    const save = el('button', 'pt-btn pt-btn-primary pt-btn-sm', 'Save') as HTMLButtonElement;
    save.type = 'button';
    const cancel = el('button', 'pt-btn pt-btn-sm', 'Cancel') as HTMLButtonElement;
    cancel.type = 'button';
    bar.append(save, cancel);

    const commit = () => {
      const text = tidy(field.value, oneLine);
      if (opts.required && !text) { field.focus(); return; }
      if (text === opts.value) { read(); return; }
      opts.value = text;
      read();
      opts.save(text);
    };
    save.addEventListener('click', commit);
    cancel.addEventListener('click', read);
    field.addEventListener('keydown', (ev) => {
      const k = ev as KeyboardEvent;
      // Escape belongs to the text box while it is open, not to the
      // panel: losing a half-written note to a stray key is worse than
      // one more press to close.
      if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); read(); }
      if (k.key === 'Enter' && (oneLine || k.metaKey || k.ctrlKey)) { k.preventDefault(); commit(); }
    });

    slot.append(field, bar);
    field.focus();
    const end = field.value.length;
    try { field.setSelectionRange(end, end); } catch { /* not every input type */ }
  };

  read();
  return box;
}

/** "Feeds", and under it one line per piece: its name and when it
 *  posts, read from the piece as it stands now. */
export function feedsBlock(pieces: readonly FedPiece[], choose?: () => void): HTMLElement | null {
  if (!pieces.length && !choose) return null;
  const box = el('div', 'pt-feeds');
  box.appendChild(el('h3', 'pt-edit-label', 'Feeds'));
  if (pieces.length) {
    const list = el('ul', 'pt-feeds-list');
    for (const p of pieces) list.appendChild(el('li', undefined, fedLine(p)));
    box.appendChild(list);
  }
  if (choose) {
    const b = el('button', 'pt-edit-read pt-edit-empty') as HTMLButtonElement;
    b.type = 'button';
    b.appendChild(icon(pieces.length ? 'edit' : 'plus'));
    b.appendChild(el('span', undefined, pieces.length ? 'Change pieces' : 'Choose the pieces this feeds'));
    b.addEventListener('click', choose);
    box.appendChild(b);
  }
  return box;
}
