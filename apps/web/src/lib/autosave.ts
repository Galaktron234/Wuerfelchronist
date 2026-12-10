import type { LocalStore } from './store';

type Data = Record<string, unknown>;
type Change = (data: Data) => Data;
interface PendingSave {
  db: LocalStore;
  id: string;
  draft: Data;
  changes: Change[];
  timer?: ReturnType<typeof setTimeout>;
  writing?: Promise<void>;
  failed: boolean;
}

// Failed writes outlive the editor that created them; another page can retry them.
const pending = new Map<string, PendingSave>();
const key = (db: LocalStore, id: string) => `${db.name}\0${id}`;
const listeners = new Set<() => void>();
let revision = 0;
export const autosaveRevision = () => revision;
export function subscribeAutosaves(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function changed() { revision++; listeners.forEach((listener) => listener()); }
export const pendingAutosave = (db: LocalStore, id: string) => pending.get(key(db, id));
export const failedAutosaves = (db: LocalStore) => [...pending.values()].filter((p) => p.db === db && p.failed).length;

export function queueAutosave(db: LocalStore, id: string, initial: Data, change: Change, delay: number): void {
  const p = pending.get(key(db, id)) ?? { db, id, draft: initial, changes: [], failed: false };
  p.draft = change(p.draft);
  p.changes.push(change);
  pending.set(key(db, id), p);
  clearTimeout(p.timer);
  p.timer = setTimeout(() => { void flush(p).catch(() => undefined); }, delay);
  changed();
}

async function flush(p: PendingSave): Promise<void> {
  clearTimeout(p.timer);
  if (p.writing) { await p.writing; return flush(p); }
  if (!p.changes.length) return;
  const batch = p.changes.splice(0);
  p.writing = p.db.updateDoc(p.id, (data) => batch.reduce((current, change) => change(current), data))
    .then(() => { p.failed = false; })
    .catch((error: unknown) => {
      // These edits happened before any edits queued while the transaction was running.
      p.changes.unshift(...batch);
      p.failed = true;
      throw error;
    })
    .finally(() => {
      p.writing = undefined;
      if (!p.changes.length) pending.delete(key(p.db, p.id));
      changed();
    });
  await p.writing;
  if (p.changes.length) await flush(p);
}

export async function flushAutosave(db: LocalStore, id: string): Promise<void> {
  const p = pending.get(key(db, id));
  if (p) await flush(p);
}

/** Flush all of this account's editors, including writes retained after unmount. */
export async function flushAutosaves(db: LocalStore): Promise<void> {
  const results = await Promise.allSettled([...pending.values()].filter((p) => p.db === db).map(flush));
  const failure = results.find((r) => r.status === 'rejected');
  if (failure?.status === 'rejected') throw failure.reason;
}

if (typeof window !== 'undefined') window.addEventListener('beforeunload', (event) => {
  if (pending.size) { event.preventDefault(); event.returnValue = ''; }
});
