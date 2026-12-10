import { useCallback, useRef, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react';
import { useApp } from './app-context';

const PREFIX = 'wuerfelchronist.draft.v1.';
const LIMIT = 512 * 1024;
type Draft = { value: string; initial: string; base: string | null; edited: boolean; error: 'read' | 'write' | 'clear' | 'conflict' | null };
const drafts = new Map<string, Draft>();
const listeners = new Set<() => void>();
let revision = 0;

export function subscribeDrafts(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const draftRevision = () => revision;
const changed = () => { revision++; for (const listener of listeners) listener(); };
const accountPrefix = (accountId: string) => `${PREFIX}${encodeURIComponent(accountId)}/`;
const tabKey = (key: string) => `${key}.tab`;

function parse(raw: string | null, initial: string): string {
  if (raw === null) return initial;
  const saved: unknown = JSON.parse(raw);
  if (typeof saved !== 'string' || saved.length > LIMIT) throw new Error('Invalid draft');
  return saved;
}

function read(key: string, initial: string): Draft {
  const cached = drafts.get(key);
  if (cached) return cached;
  let value = initial;
  let base: string | null = null;
  let own: string | null = null;
  let edited = false;
  let error: Draft['error'] = null;
  try { base = localStorage.getItem(key); } catch { error = 'read'; }
  try { own = sessionStorage.getItem(tabKey(key)); } catch { error = 'read'; }
  try {
    value = parse(own ?? base, initial);
    edited = own !== null;
    if (!error && own !== null && own !== base) error = 'conflict';
  } catch { error = 'read'; }
  const draft = { value, initial, base, edited, error };
  drafts.set(key, draft);
  return draft;
}

function write(key: string, value: string, clear = false): void {
  const old = drafts.get(key)!;
  let base = old.base;
  let error: Draft['error'] = null;
  try {
    const actual = localStorage.getItem(key);
    if (clear) {
      // Another tab's newer draft is not part of this successful submission.
      if (actual === old.base || actual === JSON.stringify(old.value)) localStorage.removeItem(key);
      sessionStorage.removeItem(tabKey(key));
      base = null;
    } else {
      if (value.length > LIMIT) throw new Error('Draft too large');
      const raw = JSON.stringify(value);
      // Session storage is independent in every tab, including duplicated tabs.
      // Its copy restores this tab's text even if another tab changes the common draft.
      sessionStorage.setItem(tabKey(key), raw);
      if ((old.error === 'conflict' || actual !== old.base) && actual !== raw) error = 'conflict';
      else { localStorage.setItem(key, raw); base = raw; }
    }
  } catch { error = clear ? 'clear' : 'write'; }
  drafts.set(key, { ...old, value, base, edited: !clear, error });
  changed();
}

if (typeof window !== 'undefined') window.addEventListener('storage', (event) => {
  const keys = event.key === null ? [...drafts.keys()] : drafts.has(event.key) ? [event.key] : [];
  for (const key of keys) {
    const draft = drafts.get(key)!;
    try {
      const actual = localStorage.getItem(key);
      if (actual === draft.base) continue;
      const conflict = draft.edited && actual !== JSON.stringify(draft.value);
      drafts.set(key, conflict ? { ...draft, error: 'conflict' } : { ...draft, value: parse(actual, draft.initial), base: actual, error: null });
    } catch { drafts.set(key, { ...draft, error: 'read' }); }
    changed();
  }
});

/** New, unsaved text belongs to this account and an explicit adventure/entity key.
 * Write in the input handler so an immediate refresh cannot outrun an effect/debounce.
 * clear(savedValue) keeps text typed while an asynchronous save was in flight.
 */
export function useDraft(scope: string, initial = ''): [string, Dispatch<SetStateAction<string>>, (savedValue?: string) => void] {
  const { user } = useApp();
  const key = `${accountPrefix(user.id)}${encodeURIComponent(scope)}`;
  const snapshot = useSyncExternalStore(subscribeDrafts, () => read(key, initial), () => read(key, initial));
  const set = useCallback<Dispatch<SetStateAction<string>>>((next) => {
    const value = typeof next === 'function' ? next(read(key, initial).value) : next;
    write(key, value);
  }, [key, initial]);
  const clear = useCallback((savedValue = snapshot.value) => {
    if (read(key, initial).value === savedValue) write(key, initial, true);
  }, [key, initial, snapshot.value]);
  return [snapshot.value, set, clear];
}

/** Small related text fields are saved together, with unknown stored values rejected. */
export function useDraftFields<T extends Record<string, string>>(scope: string, initial: T): [T, Dispatch<SetStateAction<T>>, (savedValue?: T) => void] {
  const [raw, setRaw, clearRaw] = useDraft(scope, JSON.stringify(initial));
  const parse = (value: string): T => {
    try {
      const saved: unknown = JSON.parse(value);
      if (saved && typeof saved === 'object' && !Array.isArray(saved) && Object.values(saved).every((field) => typeof field === 'string')) return { ...initial, ...saved };
    } catch { /* The malformed value stays on disk until the user edits it. */ }
    return initial;
  };
  const fields = parse(raw);
  return [fields, (next) => setRaw((old) => JSON.stringify(typeof next === 'function' ? next(parse(old)) : next)), (saved = fields) => clearRaw(JSON.stringify(saved))];
}

export function draftErrors(accountId: string): number {
  const prefix = accountPrefix(accountId);
  return [...drafts].filter(([key, draft]) => key.startsWith(prefix) && draft.error !== null).length;
}

export function draftConflicts(accountId: string): { key: string; own: string; other: string }[] {
  return [...drafts].filter(([key, draft]) => key.startsWith(accountPrefix(accountId)) && draft.error === 'conflict').map(([key, draft]) => {
    let other = '';
    try { other = parse(localStorage.getItem(key), draft.initial); } catch { /* The warning offers recovery of this tab's valid copy. */ }
    return { key, own: draft.value, other };
  });
}

export function resolveDraft(accountId: string, key: string, choice: 'own' | 'other'): void {
  const draft = drafts.get(key);
  if (!key.startsWith(accountPrefix(accountId)) || draft?.error !== 'conflict') return;
  try {
    const actual = localStorage.getItem(key);
    const value = choice === 'own' ? draft.value : parse(actual, draft.initial);
    drafts.set(key, { ...draft, base: actual, error: null });
    write(key, value);
  } catch { drafts.set(key, { ...draft, error: 'write' }); changed(); }
}

export function retryDrafts(accountId: string): void {
  const prefix = accountPrefix(accountId);
  for (const [key, draft] of [...drafts]) {
    if (!key.startsWith(prefix) || !draft.error || draft.error === 'conflict') continue;
    // A later read failure must not replace unsaved edits with an older disk copy.
    if (draft.error === 'read' && !draft.edited) {
      drafts.delete(key);
      read(key, draft.initial);
      changed();
    } else write(key, draft.value, draft.error === 'clear');
  }
}

/** A form submission must not discard a draft or run twice while saving. */
export function useDraftSubmit() {
  const { locale } = useApp();
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (operation: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try { await operation(); }
    catch { setError(locale === 'de' ? 'Speichern fehlgeschlagen. Dein Entwurf bleibt erhalten.' : 'Saving failed. Your draft has been kept.'); }
    finally { running.current = false; setBusy(false); }
  };
  return { run, busy, error };
}
