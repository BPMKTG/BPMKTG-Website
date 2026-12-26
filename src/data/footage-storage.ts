// ─────────────────────────────────────────────────────────────────
// Where a client keeps their footage.
//
// Asked on the intake form and, for anyone who was never asked, once
// on the portal's Files tab. It is data only: the Vault reads Google
// Drive whatever the answer is. The option names are Notion's, so
// they must match its select options character for character.
// ─────────────────────────────────────────────────────────────────

export const FOOTAGE_STORAGE = ['Google Drive', 'Dropbox', 'Other'] as const;
export type FootageStorage = typeof FOOTAGE_STORAGE[number];

/** The Clients fields the answer is kept in. */
export const FOOTAGE_FIELD = 'Footage Storage';
export const FOOTAGE_OTHER_FIELD = 'Footage Storage (Other)';

/** The intake form's own two questions. */
export const INTAKE_FOOTAGE_PROP = 'Where do you keep your footage?';
export const INTAKE_FOOTAGE_OTHER_PROP = 'Other storage service';

export const FOOTAGE_OTHER_MAX = 80;

export interface FootageAnswer { storage: FootageStorage; other: string | null }

/** One line, trimmed, capped. A name, not a paragraph. */
function oneLine(value: unknown): string {
  return typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, FOOTAGE_OTHER_MAX)
    : '';
}

/**
 * What a posted answer says, or null when it is not one.
 *
 * The service's name is kept only with "Other": a client who typed a
 * name and then picked Dropbox meant Dropbox.
 */
export function readFootageAnswer(body: unknown): FootageAnswer | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const storage = FOOTAGE_STORAGE.find((s) => s === b.storage);
  if (!storage) return null;
  const other = storage === 'Other' ? oneLine(b.other) : '';
  return { storage, other: other || null };
}

/** "Google Drive", "Other: Frame.io", or null when never answered. */
export function footageLine(storage: string | null | undefined, other?: string | null): string | null {
  if (!storage) return null;
  const name = oneLine(other);
  return storage === 'Other' && name ? `Other: ${name}` : storage;
}
