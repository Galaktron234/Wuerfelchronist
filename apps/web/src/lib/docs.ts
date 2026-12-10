import { liveQuery } from 'dexie';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { store, type LocalDoc, type LocalStore } from './store';
import { getRecordingState, stopRecording } from './aufnahme';
import { autosaveRevision, flushAutosave, flushAutosaves, pendingAutosave, queueAutosave, subscribeAutosaves } from './autosave';
export { flushAutosaves, restoreAutosaves } from './autosave';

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
  const db = store;
  await db.saveDoc({ id, type, system, parentId, data: data as unknown as Record<string, unknown>, deleted: false });
}

export async function updateData<T>(id: string, change: (data: T) => T): Promise<void> {
  const db = store;
  await db.updateDoc(id, (d) => change(d as unknown as T) as unknown as Record<string, unknown>);
}

export async function removeDocTx(id: string): Promise<void> {
  const db = store;
  await flushAutosaves(db);
  const descendants = (docs: LocalDoc[]) => {
    const ids = new Set([id]);
    const children = new Map<string, string[]>();
    for (const doc of docs) {
      if (doc.parentId) children.set(doc.parentId, [...(children.get(doc.parentId) ?? []), doc.id]);
    }
    const pending = [id];
    while (pending.length) {
      for (const child of children.get(pending.pop()!) ?? []) {
        if (!ids.has(child)) { ids.add(child); pending.push(child); }
      }
    }
    return ids;
  };
  // Erst den letzten Audio-Chunk sichern; auf MediaRecorder darf innerhalb einer
  // IndexedDB-Transaktion nicht gewartet werden.
  const recordingId = getRecordingState().sitzungId;
  if (recordingId && descendants(await db.docs.toArray()).has(recordingId)) await stopRecording(recordingId);
  await db.transaction('rw', db.docs, db.audio, db.conflicts, async () => {
    const docs = await db.docs.toArray();
    if (!docs.some((doc) => doc.id === id)) return;
    const ids = descendants(docs);
    for (const doc of docs) {
      if (ids.has(doc.id) && !doc.deleted) await db.saveDoc({ ...doc, deleted: true });
    }
    await db.audio.where('sitzungId').anyOf([...ids]).delete();
    await db.conflicts.bulkDelete([...ids]);
  });
}

export const removeDoc = (id: string) => removeDocTx(id);

/**
 * Bearbeitungsstand mit automatischem Speichern: Änderungen gehen sofort in den
 * lokalen Zustand und das synchrone, kontogebundene Tab-Journal. Nach kurzer Pause
 * folgt die Datenbanktransaktion. Das Journal wird vor dem ersten Editor nach einem
 * Reload wiederhergestellt; ein Wechsel des Dokuments leert die Schreibwarteschlange.
 */
export function useAutosave<T>(doc: Doc<T> | null | undefined, delay = 500): [T | null, (change: (d: T) => T) => void, boolean, () => Promise<void>] {
  const docStore = store;
  const docId = doc?.id ?? null;
  const revision = useSyncExternalStore(subscribeAutosaves, autosaveRevision, autosaveRevision);
  const pending = docId ? pendingAutosave(docStore, docId) : undefined;
  const [draft, setDraft] = useState<{ id: string | null; data: T | null }>({ id: docId, data: doc?.data ?? null });
  const flush = () => docId ? flushAutosave(docStore, docId) : Promise.resolve();

  // Keep the displayed draft until the committed live query catches up. Failed
  // queues can also restore their draft when an editor is opened again.
  useEffect(() => {
    if (!pending) setDraft({ id: docId, data: doc?.data ?? null });
  }, [docId, doc?.doc.changedAt, doc?.doc.version, doc?.doc.data]);
  useEffect(() => {
    if (pending) setDraft({ id: docId, data: pending.draft as unknown as T });
  }, [revision, docId]);
  useEffect(() => () => {
    if (docId) void flushAutosave(docStore, docId).catch(() => undefined);
  }, [docStore, docId]);

  const change = (fn: (d: T) => T) => {
    if (!doc) return;
    queueAutosave(docStore, doc.id, (draft.id === doc.id ? draft.data : doc.data) as unknown as Record<string, unknown>,
      (data) => fn(data as unknown as T) as unknown as Record<string, unknown>, delay);
  };
  return [pending ? pending.draft as unknown as T : draft.id === docId ? draft.data : doc?.data ?? null, change, !!pending, flush];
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
