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
  stand?: string;
  neuAufgesetzt?: boolean;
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
export async function syncDocuments(store: LocalStore, fetcher: Fetcher = fetch, versuch = 0): Promise<SyncOutcome> {
  const dirty = await store.docs.where('dirty').equals(1).toArray();
  const cursor = await store.getMeta<number>('docCursor', 0);
  const stand = await store.getMeta<string>('docStand', '');
  const res = await fetcher('/api/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      deviceId: await store.deviceId(),
      cursor,
      ...(stand ? { stand } : {}),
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
  if (body.neuAufgesetzt) {
    if (versuch > 0) throw new Error('Abgleich: Server meldet erneut einen neuen Datenstand');
    await neuAbgleichen(store, fetcher);
    return syncDocuments(store, fetcher, versuch + 1);
  }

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
    if (body.stand) await store.setMeta('docStand', body.stand);
  });
  return { sent: dirty.length, accepted: body.accepted.length, pulled: body.pull.length, conflicts: body.conflicts.length };
}

/**
 * Der Server wurde auf eine Sicherung zurückgesetzt. Alles neu holen; was dieses Gerät
 * Neueres hat (spätere Fassungen, nach der Sicherung angelegte Dokumente), wird zum
 * Hochladen vorgemerkt, damit nichts verloren geht.
 */
async function neuAbgleichen(store: LocalStore, fetcher: Fetcher): Promise<void> {
  const res = await fetcher('/api/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ deviceId: await store.deviceId(), cursor: 0, changes: [] }),
  });
  if (!res.ok) throw new Error(`Abgleich fehlgeschlagen: HTTP ${res.status}`);
  const body = (await res.json()) as SyncResponse;
  const aufServer = new Map(body.pull.map((d) => [d.id, d]));
  await store.transaction('rw', store.docs, store.meta, async () => {
    for (const local of await store.docs.toArray()) {
      const s = aufServer.get(local.id);
      if (!s) {
        // Nach der Sicherung entstanden (oder nie hochgeladen): als neu hochladen.
        if (local.version > 0 || local.dirty === 1) await store.docs.put({ ...local, version: 0, dirty: 1 });
        continue;
      }
      if (local.dirty === 1 || local.version > s.version) {
        // Eigene Fassung ist neuer als der zurückgespielte Stand: auf dessen Version setzen und hochladen.
        await store.docs.put({ ...local, version: s.version, dirty: 1 });
      } else {
        await store.docs.put(fromServer(s));
      }
    }
    for (const s of body.pull) if (!(await store.docs.get(s.id))) await store.docs.put(fromServer(s));
    await store.setMeta('docCursor', body.cursor);
    if (body.stand) await store.setMeta('docStand', body.stand);
  });
}

export type KonfliktWahl = 'lokal' | 'server' | 'kopie' | 'verwerfen';

/** Anzeigename eines Dokuments (Titel oder Name), falls vorhanden. */
export function docName(d: { data: Record<string, unknown> } | null | undefined): string {
  const x = d?.data;
  return typeof x?.titel === 'string' ? x.titel : typeof x?.name === 'string' ? x.name : '';
}

/**
 * Konflikt lösen:
 * - lokal: eigene Fassung behalten (überschreibt den Server beim nächsten Abgleich)
 * - server: Fassung vom Server übernehmen
 * - kopie: beide behalten; die eigene Fassung wird als Kopie mit neuer ID gespeichert
 * - verwerfen: eigene Fassung verwerfen (Server-Fassung, falls vorhanden, bleibt)
 */
export async function resolveConflict(store: LocalStore, id: string, keep: KonfliktWahl, kopieZusatz = ' (Kopie)'): Promise<string | null> {
  const c = await store.conflicts.get(id);
  if (!c) return null;
  let neueId: string | null = null;
  await store.transaction('rw', store.docs, store.conflicts, async () => {
    if (keep === 'lokal' && c.reason !== 'fremd') {
      // Eigene Fassung auf die Serverversion setzen, damit der nächste Abgleich sie annimmt.
      await store.docs.put({ ...c.local, version: c.server?.version ?? c.local.version, dirty: 1 });
    } else {
      if (keep === 'kopie' || (keep === 'lokal' && c.reason === 'fremd')) {
        neueId = `${c.local.type}:${crypto.randomUUID()}`;
        const data = { ...c.local.data };
        if (typeof data.titel === 'string') data.titel = `${data.titel}${kopieZusatz}`;
        else if (typeof data.name === 'string') data.name = `${data.name}${kopieZusatz}`;
        await store.docs.put({ ...c.local, id: neueId, data, version: 0, dirty: 1, changedAt: new Date().toISOString() });
      }
      if (c.server) await store.docs.put(c.server);
      else await store.docs.delete(id);
    }
    await store.conflicts.delete(id);
  });
  return neueId;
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
