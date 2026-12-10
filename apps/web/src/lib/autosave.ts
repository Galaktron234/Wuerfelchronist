import type { LocalDoc, LocalStore } from './store';
import { journalKey, journalPrefix, mergeDraft, readJournal, receiptKey, type AutosaveJournal, type DraftData as Data } from './autosave-journal';

type Change = (data: Data) => Data;
interface PendingSave {
  db: LocalStore;
  id: string;
  token: string;
  sequence: number;
  committed: number;
  base: Data;
  draft: Data;
  changes: { sequence: number; apply: Change }[];
  inFlight?: AutosaveJournal['inFlight'];
  timer?: ReturnType<typeof setTimeout>;
  writing?: Promise<void>;
  failed: boolean;
  journalFailed: boolean;
}
export interface AutosaveRecovery {
  key: string;
  id: string;
  reason: 'overlap' | 'missing' | 'deleted' | 'conflict' | 'invalid' | 'storage' | 'write';
  raw: string;
  journal?: AutosaveJournal;
  current?: LocalDoc;
  fields?: string[];
}

// A journal belongs to this tab and account; copying a tab is safe through atomic receipts.
const pending = new Map<string, PendingSave>();
const recoveries = new Map<string, { db: LocalStore; issue: AutosaveRecovery }>();
const restoring = new Map<LocalStore, Promise<void>>();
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
export const failedAutosaves = (db: LocalStore) => [...pending.values()].filter((p) => p.db === db && (p.failed || p.journalFailed)).length;
export const recoverableAutosaves = (db: LocalStore) => [...recoveries.values()].filter((entry) => entry.db === db).map((entry) => entry.issue);
const record = (p: PendingSave): AutosaveJournal => ({ format: 1, id: p.id, token: p.token, sequence: p.sequence,
  committed: p.committed, base: p.base, draft: p.draft, ...(p.inFlight ? { inFlight: p.inFlight } : {}) });
const storageKey = (p: PendingSave) => journalKey(p.db.name, p.id, p.token);
function checkpoint(p: PendingSave): void {
  try { sessionStorage.setItem(storageKey(p), JSON.stringify(record(p))); p.journalFailed = false; }
  catch { p.journalFailed = true; }
}
function clearCheckpoint(db: LocalStore, name: string): void {
  // If removal fails, the transaction receipt prevents a stale draft from being replayed.
  try { sessionStorage.removeItem(name); } catch { /* The document is already durable. */ }
  recoveries.delete(key(db, name));
}
function issue(db: LocalStore, value: AutosaveRecovery): void { recoveries.set(key(db, value.key), { db, issue: value }); }

export function queueAutosave(db: LocalStore, id: string, initial: Data, change: Change, delay: number): void {
  const p = pending.get(key(db, id)) ?? { db, id, token: crypto.randomUUID(), sequence: 0, committed: 0,
    base: structuredClone(initial), draft: structuredClone(initial), changes: [], failed: false, journalFailed: false };
  p.draft = change(p.draft);
  p.changes.push({ sequence: ++p.sequence, apply: change });
  pending.set(key(db, id), p);
  // Synchronous: refresh cannot outrun an effect or the debounce timer.
  checkpoint(p);
  clearTimeout(p.timer);
  p.timer = setTimeout(() => { void flush(p).catch(() => undefined); }, delay);
  changed();
}

async function flush(p: PendingSave): Promise<void> {
  clearTimeout(p.timer);
  if (p.writing) { await p.writing; return flush(p); }
  if (!p.changes.length) return;
  const batch = p.changes.splice(0);
  const through = batch.at(-1)!.sequence;
  p.inFlight = { sequence: through, draft: structuredClone(p.draft) };
  checkpoint(p);
  p.writing = p.db.transaction('rw', p.db.docs, p.db.meta, async () => {
    const received = await p.db.getMeta<number>(receiptKey(p.token), 0);
    const current = await p.db.docs.get(p.id);
    if (!current || current.deleted) {
      issue(p.db, { key: storageKey(p), id: p.id, reason: current?.deleted ? 'deleted' : 'missing', raw: JSON.stringify(record(p)), journal: record(p), current });
      throw new Error('Editor document is no longer available');
    }
    const unapplied = batch.filter((change) => change.sequence > received);
    if (unapplied.length) {
      await p.db.updateDoc(p.id, (data) => unapplied.reduce((value, change) => change.apply(value), data));
      await p.db.setMeta(receiptKey(p.token), Math.max(received, through));
    }
    return { doc: (await p.db.docs.get(p.id))!, received: Math.max(received, through) };
  }).then(({ doc, received }) => {
    p.failed = false;
    p.committed = received;
    p.base = structuredClone(doc.data);
    p.changes = p.changes.filter((change) => change.sequence > received);
    p.draft = p.changes.reduce((data, change) => change.apply(data), structuredClone(doc.data));
    p.inFlight = undefined;
    if (p.changes.length) checkpoint(p);
    else clearCheckpoint(p.db, storageKey(p));
  }).catch((error: unknown) => {
    // These edits happened before any edits queued while the transaction was running.
    p.changes.unshift(...batch);
    p.failed = true;
    p.inFlight = undefined;
    checkpoint(p);
    throw error;
  }).finally(() => {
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

async function recover(db: LocalStore, name: string, raw: string, accept?: LocalDoc): Promise<boolean> {
  let journal: AutosaveJournal;
  try {
    journal = readJournal(raw);
    if (name !== journalKey(db.name, journal.id, journal.token)) throw new Error('Wrong draft scope');
  } catch {
    issue(db, { key: name, id: '', reason: 'invalid', raw });
    return false;
  }
  if (pendingAutosave(db, journal.id)?.token === journal.token) return false;
  try {
    const restored = await db.transaction('rw', db.docs, db.meta, db.conflicts, async () => {
      const received = await db.getMeta<number>(receiptKey(journal.token), 0);
      if (received >= journal.sequence) return true;
      const current = await db.docs.get(journal.id);
      const value = { key: name, id: journal.id, raw, journal, current };
      if (!current || current.deleted) {
        issue(db, { ...value, reason: current?.deleted ? 'deleted' : 'missing' });
        return false;
      }
      if (await db.conflicts.get(current.id)) { issue(db, { ...value, reason: 'conflict' }); return false; }
      const base = received === journal.committed ? journal.base : received === journal.inFlight?.sequence ? journal.inFlight.draft : null;
      const merged = mergeDraft(base ?? journal.base, journal.draft, current.data);
      const accepted = accept && accept.changedAt === current.changedAt && accept.version === current.version;
      if ((!base || merged.overlaps.length) && !accepted) {
        issue(db, { ...value, reason: 'overlap', fields: merged.overlaps.length ? merged.overlaps : Object.keys(journal.draft) });
        return false;
      }
      await db.saveDoc({ ...current, data: merged.data });
      await db.setMeta(receiptKey(journal.token), journal.sequence);
      return true;
    });
    if (restored) clearCheckpoint(db, name);
    return restored;
  } catch {
    issue(db, { key: name, id: journal.id, reason: 'write', raw, journal });
    return false;
  }
}

/** Call after selecting the account store and before mounting editors or starting sync. */
export function restoreAutosaves(db: LocalStore): Promise<void> {
  const running = restoring.get(db);
  if (running) return running;
  const load = (async () => {
    const prefix = journalPrefix(db.name);
    const entries: [string, string][] = [];
    try {
      for (let i = 0; i < sessionStorage.length; i++) {
        const name = sessionStorage.key(i);
        if (name?.startsWith(prefix)) {
          const raw = sessionStorage.getItem(name);
          if (raw !== null) entries.push([name, raw]);
        }
      }
      recoveries.delete(key(db, prefix));
    } catch { issue(db, { key: prefix, id: '', raw: '', reason: 'storage' }); }
    for (const [name, raw] of entries) await recover(db, name, raw);
    changed();
  })().finally(() => { restoring.delete(db); });
  restoring.set(db, load);
  return load;
}

/** Explicit acceptance is checked against the exact document shown in the preview. */
export async function applyRecoveredAutosave(db: LocalStore, name: string): Promise<boolean> {
  const saved = recoveries.get(key(db, name))?.issue;
  if (!saved?.current || saved.reason !== 'overlap') return false;
  const applied = await recover(db, name, saved.raw, saved.current);
  changed();
  return applied;
}

export function discardRecoveredAutosave(db: LocalStore, name: string): void {
  const saved = recoveries.get(key(db, name))?.issue;
  if (!saved) return;
  const p = saved.journal ? pendingAutosave(db, saved.id) : undefined;
  if (p?.writing) return;
  try { sessionStorage.removeItem(name); }
  catch { issue(db, { ...saved, reason: 'storage' }); changed(); return; }
  if (p && p.token === saved.journal?.token) { clearTimeout(p.timer); pending.delete(key(db, p.id)); }
  recoveries.delete(key(db, name));
  changed();
}

if (typeof window !== 'undefined') window.addEventListener('beforeunload', (event) => {
  if (pending.size || recoveries.size) { event.preventDefault(); event.returnValue = ''; }
});
