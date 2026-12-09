import type { LibraryEntry } from '@slz/shared';
import type { Conflict, LocalDoc, LocalStore } from './store';

interface ServerDoc {
  id: string;
  type: string;
  system: string | null;
  parentId: string | null;
  version: number;
  data: Record<string, unknown>;
  deleted: boolean;
  updatedAt: string;
}

interface SyncResponse {
  accepted: { id: string; version: number }[];
  conflicts: { id: string; server: ServerDoc | null; reason: 'version' | 'fremd' }[];
  pull: ServerDoc[];
  cursor: number;
}

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

const fromServer = (d: ServerDoc): LocalDoc => ({
  id: d.id,
  type: d.type,
  system: d.system,
  parentId: d.parentId,
  version: d.version,
  data: d.data,
  deleted: d.deleted,
  dirty: 0,
  changedAt: d.updatedAt,
});

export interface SyncOutcome {
  sent: number;
  accepted: number;
  pulled: number;
  conflicts: number;
}

/**
 * Ein Abgleich: lokale Änderungen hochladen, Serveränderungen holen.
 * Lokale, noch nicht hochgeladene Änderungen werden nie still überschrieben.
 */
export async function syncDocuments(store: LocalStore, fetcher: Fetcher = fetch): Promise<SyncOutcome> {
  const dirty = await store.docs.where('dirty').equals(1).toArray();
  const cursor = await store.getMeta<number>('docCursor', 0);
  const res = await fetcher('/api/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      deviceId: await store.deviceId(),
      cursor,
      changes: dirty.map((d) => ({
        id: d.id,
        type: d.type,
        system: d.system,
        parentId: d.parentId,
        baseVersion: d.version,
        data: d.data,
        deleted: d.deleted,
        changedAt: d.changedAt,
      })),
    }),
  });
  if (!res.ok) throw new Error(`Abgleich fehlgeschlagen: HTTP ${res.status}`);
  const body = (await res.json()) as SyncResponse;

  // Stand, der hochgeladen wurde. Wurde ein Dokument während des Abgleichs lokal
  // weiter geändert, bleibt die neuere lokale Fassung erhalten und geht beim nächsten Mal hoch.
  const gesendet = new Map(dirty.map((d) => [d.id, d.changedAt]));
  const seitdemGeaendert = (d: LocalDoc | undefined) => !!d && d.dirty === 1 && gesendet.has(d.id) && d.changedAt !== gesendet.get(d.id);

  await store.transaction('rw', store.docs, store.conflicts, store.meta, async () => {
    for (const a of body.accepted) {
      const d = await store.docs.get(a.id);
      if (d) await store.docs.put({ ...d, version: a.version, dirty: seitdemGeaendert(d) ? 1 : 0 });
    }
    for (const c of body.conflicts) {
      const local = await store.docs.get(c.id);
      if (local) {
        const conflict: Conflict = { id: c.id, local, server: c.server ? fromServer(c.server) : null, reason: c.reason };
        await store.conflicts.put(conflict);
      }
    }
    for (const s of body.pull) {
      const local = await store.docs.get(s.id);
      const accepted = body.accepted.some((a) => a.id === s.id);
      if (accepted && seitdemGeaendert(local)) continue;
      if (local?.dirty === 1 && !accepted) {
        // Lokal geändert und auf dem Server auch: nicht überschreiben, als Konflikt vormerken.
        if (s.version > local.version) await store.conflicts.put({ id: s.id, local, server: fromServer(s), reason: 'version' });
        continue;
      }
      await store.docs.put(fromServer(s));
    }
    await store.setMeta('docCursor', body.cursor);
  });
  return { sent: dirty.length, accepted: body.accepted.length, pulled: body.pull.length, conflicts: body.conflicts.length };
}

/** Konflikt lösen: entweder die eigene Fassung behalten oder die vom Server übernehmen. */
export async function resolveConflict(store: LocalStore, id: string, keep: 'lokal' | 'server'): Promise<void> {
  const c = await store.conflicts.get(id);
  if (!c) return;
  await store.transaction('rw', store.docs, store.conflicts, async () => {
    if (keep === 'server' && c.server) {
      await store.docs.put(c.server);
    } else {
      // Eigene Fassung auf die Serverversion setzen, damit der nächste Abgleich sie annimmt.
      await store.docs.put({ ...c.local, version: c.server?.version ?? c.local.version, dirty: 1 });
    }
    await store.conflicts.delete(id);
  });
}

/** Bibliothek für die Offline-Nutzung holen (nur Änderungen seit dem letzten Mal). */
export async function syncLibrary(store: LocalStore, fetcher: Fetcher = fetch): Promise<number> {
  let since = await store.getMeta<number>('libCursor', 0);
  let total = 0;
  for (;;) {
    const res = await fetcher(`/api/library-changes?since=${since}&limit=1000`);
    if (!res.ok) throw new Error(`Bibliothek: HTTP ${res.status}`);
    const body = (await res.json()) as { entries: LibraryEntry[]; cursor: number; more: boolean };
    await store.library.bulkPut(body.entries.map((e) => ({ id: e.id, system: e.system, kind: e.kind, name: e.name, entry: e })));
    total += body.entries.length;
    since = body.cursor;
    await store.setMeta('libCursor', since);
    if (!body.more) break;
  }
  return total;
}
