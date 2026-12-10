export type DraftData = Record<string, unknown>;
export interface AutosaveJournal {
  format: 1;
  id: string;
  token: string;
  sequence: number;
  committed: number;
  base: DraftData;
  draft: DraftData;
  inFlight?: { sequence: number; draft: DraftData };
}

const object = (value: unknown): value is DraftData => !!value && typeof value === 'object' && !Array.isArray(value);
const sequence = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
export const journalPrefix = (name: string) => `wuerfelchronist.autosave.v1.${encodeURIComponent(name)}:`;
export const journalKey = (name: string, id: string, token: string) => `${journalPrefix(name)}${encodeURIComponent(id)}:${token}`;
export const receiptKey = (token: string) => `autosave-receipt:${token}`;

export function readJournal(raw: string): AutosaveJournal {
  const value: unknown = JSON.parse(raw);
  if (!object(value) || value.format !== 1 || typeof value.id !== 'string' || !value.id || value.id.length > 300
    || typeof value.token !== 'string' || !/^[a-zA-Z0-9-]{1,128}$/.test(value.token)
    || !sequence(value.sequence) || !sequence(value.committed) || value.sequence <= value.committed
    || !object(value.base) || !object(value.draft)) throw new Error('Invalid editor draft');
  if (value.inFlight !== undefined && (!object(value.inFlight) || !sequence(value.inFlight.sequence)
    || value.inFlight.sequence <= value.committed || value.inFlight.sequence > value.sequence || !object(value.inFlight.draft))) {
    throw new Error('Invalid editor batch');
  }
  return value as unknown as AutosaveJournal;
}

const same = (left: DraftData, right: DraftData, key: string) =>
  Object.hasOwn(left, key) === Object.hasOwn(right, key) && JSON.stringify(left[key]) === JSON.stringify(right[key]);

/** Arrays and nested objects are atomic fields: never guess how concurrent edits combine. */
export function mergeDraft(base: DraftData, draft: DraftData, current: DraftData): { data: DraftData; overlaps: string[] } {
  const data = { ...current };
  const overlaps: string[] = [];
  for (const key of new Set([...Object.keys(base), ...Object.keys(draft)])) {
    if (same(base, draft, key)) continue;
    if (!same(base, current, key) && !same(draft, current, key)) overlaps.push(key);
    if (Object.hasOwn(draft, key)) Object.defineProperty(data, key, { value: draft[key], configurable: true, enumerable: true, writable: true });
    else delete data[key];
  }
  return { data, overlaps };
}
