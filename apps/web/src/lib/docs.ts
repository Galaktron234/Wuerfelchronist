import { liveQuery } from 'dexie';
import { useEffect, useRef, useState } from 'react';
import { store, type LocalDoc } from './store';

/**
 * Lesen und Schreiben der Abenteuer-Dokumente im lokalen Speicher.
 * liveQuery sorgt dafür, dass die Oberfläche Änderungen aus dem Abgleich sofort zeigt.
 */

export function useLive<T>(query: () => Promise<T>, deps: unknown[], initial: T): T {
  // Ergebnis gehört zu genau diesen Abhängigkeiten; nach einem Wechsel gilt bis zur
  // ersten Antwort wieder der Anfangswert (sonst sähe man kurz das alte Ergebnis).
  const key = JSON.stringify(deps);
  const [state, setState] = useState<{ key: string; value: T }>({ key, value: initial });
  useEffect(() => {
    const sub = liveQuery(query).subscribe({ next: (value) => setState({ key, value }), error: () => undefined });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state.key === key ? state.value : initial;
}

export interface Doc<T> {
  id: string;
  data: T;
  doc: LocalDoc;
}

const wrap = <T,>(d: LocalDoc): Doc<T> => ({ id: d.id, data: d.data as unknown as T, doc: d });

/** Alle nicht gelöschten Dokumente eines Typs, optional unter einem Elterndokument. */
export function useDocs<T>(type: string, parentId?: string | null): Doc<T>[] {
  return useLive(
    async () => {
      const list = await store.docs.where('type').equals(type).toArray();
      return list.filter((d) => !d.deleted && (parentId === undefined || d.parentId === parentId)).map((d) => wrap<T>(d));
    },
    [type, parentId],
    [] as Doc<T>[],
  );
}

export function useDoc<T>(id: string | null): Doc<T> | null | undefined {
  return useLive(
    async () => {
      if (!id) return null;
      const d = await store.docs.get(id);
      return d && !d.deleted ? wrap<T>(d) : null;
    },
    [id],
    undefined as Doc<T> | null | undefined,
  );
}

export function newId(type: string): string {
  return `${type}:${crypto.randomUUID()}`;
}

export async function saveData<T>(type: string, id: string, parentId: string | null, system: string | null, data: T): Promise<void> {
  await store.saveDoc({ id, type, system, parentId, data: data as unknown as Record<string, unknown>, deleted: false });
}

export async function updateData<T>(id: string, change: (data: T) => T): Promise<void> {
  await store.updateDoc(id, (d) => change(d as unknown as T) as unknown as Record<string, unknown>);
}

export async function removeDocTx(id: string): Promise<void> {
  await store.transaction('rw', store.docs, async () => {
    const d = await store.docs.get(id);
    if (d) await store.saveDoc({ ...d, deleted: true });
  });
}

export const removeDoc = (id: string) => removeDocTx(id);

/**
 * Bearbeitungsstand mit automatischem Speichern: Änderungen gehen sofort in den
 * lokalen Zustand und nach kurzer Pause in den Speicher. Ein Wechsel des Dokuments
 * speichert vorher, was noch offen ist.
 */
export function useAutosave<T>(doc: Doc<T> | null | undefined, delay = 500): [T | null, (change: (d: T) => T) => void, boolean] {
  const [draft, setDraft] = useState<T | null>(doc?.data ?? null);
  const [dirty, setDirty] = useState(false);
  // Offene Änderungen als Funktionen: beim Speichern werden sie auf den aktuellen
  // Stand im Speicher angewendet, damit gleichzeitige Änderungen (z. B. ein neu
  // gesetzter Ausgang oder ein Abgleich) nicht überschrieben werden.
  const pending = useRef<{ id: string; fns: ((d: T) => T)[] } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const p = pending.current;
    pending.current = null;
    if (p) void updateData<T>(p.id, (d) => p.fns.reduce((acc, fn) => fn(acc), d)).then(() => setDirty(false));
  };

  // Neues Dokument geladen: offenen Stand des alten speichern, neuen übernehmen.
  const docId = doc?.id ?? null;
  useEffect(() => {
    flush();
    setDraft(doc?.data ?? null);
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId]);

  // Änderungen aus dem Speicher übernehmen, solange lokal nichts offen ist.
  useEffect(() => {
    if (doc && !pending.current) setDraft(doc.data);
  }, [doc]);

  useEffect(() => () => flush(), []);

  const change = (fn: (d: T) => T) => {
    if (!doc) return;
    if (!pending.current || pending.current.id !== doc.id) pending.current = { id: doc.id, fns: [] };
    pending.current.fns.push(fn);
    setDraft((cur) => (cur === null ? cur : fn(cur)));
    setDirty(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, delay);
  };
  return [draft, change, dirty];
}

/**
 * Auswahl in einer Liste. Nach dem Anlegen eines Eintrags wird gewartet, bis er im
 * Speicher sichtbar ist, statt kurz auf den ersten Eintrag zurückzufallen (sonst
 * landen schnelle Eingaben im falschen Dokument).
 */
export function useAuswahl<T>(items: Doc<T>[]) {
  const [sel, setSel] = useState<string | null>(null);
  const [neu, setNeu] = useState<string | null>(null);
  const found = items.find((i) => i.id === sel);
  const warten = neu !== null && neu === sel && !found;
  const aktuell = warten ? null : (found ?? items[0] ?? null);
  return {
    aktuell,
    warten,
    waehle: (id: string) => setSel(id),
    neu: (id: string) => {
      setNeu(id);
      setSel(id);
    },
  };
}
