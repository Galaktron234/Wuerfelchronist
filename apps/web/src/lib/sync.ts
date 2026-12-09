import type { LibraryEntry } from '@wuerfelchronist/shared';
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

const inFlight = new WeakMap<LocalStore, Promise<unknown>>();
function serial<T>(store: LocalStore, work: () => Promise<T>): Promise<T> {
  const previous = inFlight.get(store) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(work);
  inFlight.set(store, current);
  void current.finally(() => { if (inFlight.get(store) === current) inFlight.delete(store); }).catch(() => undefined);
  return current;
}
const headers = (store: LocalStore) => ({ 'content-type': 'application/json', ...(store.accountId ? { 'x-wuerfelchronist-account': store.accountId } : {}) });
const stillActive = (signal: AbortSignal) => signal.throwIfAborted();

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
export function syncDocuments(store: LocalStore, fetcher: Fetcher = fetch): Promise<SyncOutcome> {
  const signal = store.syncSignal;
  return serial(store, () => syncDocumentsOnce(store, fetcher, signal));
}

async function syncDocumentsOnce(store: LocalStore, fetcher: Fetcher, signal: AbortSignal, versuch = 0): Promise<SyncOutcome> {
  stillActive(signal);
  const dirty = await store.docs.where('dirty').equals(1).toArray();
  const cursor = await store.getMeta<number>('docCursor', 0);
  const stand = await store.getMeta<string>('docStand', '');
  const res = await fetcher('/api/sync', {
    method: 'POST',
    headers: headers(store),
    signal,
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
  stillActive(signal);
  if (body.neuAufgesetzt) {
    if (versuch > 0) throw new Error('Abgleich: Server meldet erneut einen neuen Datenstand');
    await neuAbgleichen(store, fetcher, signal);
    return syncDocumentsOnce(store, fetcher, signal, versuch + 1);
  }

  // Stand, der hochgeladen wurde. Wurde ein Dokument während des Abgleichs lokal
  // weiter geändert, bleibt die neuere lokale Fassung erhalten und geht beim nächsten Mal hoch.
  const gesendet = new Map(dirty.map((d) => [d.id, d.changedAt]));
  const seitdemGeaendert = (d: LocalDoc | undefined) => !!d && d.dirty === 1 && gesendet.has(d.id) && d.changedAt !== gesendet.get(d.id);

  await store.transaction('rw', store.docs, store.conflicts, store.meta, async () => {
    stillActive(signal);
    const currentStand = await store.getMeta<string>('docStand', '');
    // Another tab may already have applied a newer server generation.
    if (body.stand && currentStand && currentStand !== stand && currentStand !== body.stand)
      throw new Error('Abgleich: veraltete Antwort nach Wiederherstellung');
    for (const a of body.accepted) {
      const d = await store.docs.get(a.id);
      if (d && d.version <= a.version) await store.docs.put({ ...d, version: a.version, dirty: seitdemGeaendert(d) ? 1 : 0 });
    }
    for (const c of body.conflicts) {
      const local = await store.docs.get(c.id);
      if (local?.dirty === 1 && (!c.server || c.server.version >= local.version)) {
        const conflict: Conflict = { id: c.id, local, server: c.server ? fromServer(c.server) : null, reason: c.reason };
        await store.conflicts.put(conflict);
      }
    }
    for (const s of body.pull) {
      const local = await store.docs.get(s.id);
      if (local && local.version > s.version) continue;
      const accepted = body.accepted.some((a) => a.id === s.id);
      if (accepted && seitdemGeaendert(local)) continue;
      if (local?.dirty === 1 && !accepted) {
        // Lokal geändert und auf dem Server auch: nicht überschreiben, als Konflikt vormerken.
        if (s.version > local.version) await store.conflicts.put({ id: s.id, local, server: fromServer(s), reason: 'version' });
        continue;
      }
      await store.docs.put(fromServer(s));
    }
    await store.setMeta('docCursor', Math.max(await store.getMeta<number>('docCursor', 0), body.cursor));
    if (body.stand) await store.setMeta('docStand', body.stand);
  });
  return { sent: dirty.length, accepted: body.accepted.length, pulled: body.pull.length, conflicts: body.conflicts.length };
}

/**
 * Der Server wurde auf eine Sicherung zurückgesetzt. Alles neu holen; was dieses Gerät
 * Neueres hat (spätere Fassungen, nach der Sicherung angelegte Dokumente), wird zum
 * Hochladen vorgemerkt, damit nichts verloren geht.
 */
async function neuAbgleichen(store: LocalStore, fetcher: Fetcher, signal: AbortSignal): Promise<void> {
  stillActive(signal);
  const res = await fetcher('/api/sync', {
    method: 'POST',
    headers: headers(store),
    signal,
    body: JSON.stringify({ deviceId: await store.deviceId(), cursor: 0, changes: [] }),
  });
  if (!res.ok) throw new Error(`Abgleich fehlgeschlagen: HTTP ${res.status}`);
  const body = (await res.json()) as SyncResponse;
  stillActive(signal);
  const aufServer = new Map(body.pull.map((d) => [d.id, d]));
  await store.transaction('rw', store.docs, store.meta, async () => {
    stillActive(signal);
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
    await store.setMeta('libReset', 1);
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
    const local = await store.docs.get(id) ?? c.local;
    if (keep === 'lokal' && c.reason !== 'fremd') {
      // Eigene Fassung auf die Serverversion setzen, damit der nächste Abgleich sie annimmt.
      await store.docs.put({ ...local, version: c.server?.version ?? 0, dirty: 1 });
    } else {
      if (keep === 'kopie' || (keep === 'lokal' && c.reason === 'fremd')) {
        neueId = `${local.type}:${crypto.randomUUID()}`;
        const data = { ...local.data };
        if (typeof data.titel === 'string') data.titel = `${data.titel}${kopieZusatz}`;
        else if (typeof data.name === 'string') data.name = `${data.name}${kopieZusatz}`;
        await store.docs.put({ ...local, id: neueId, data, version: 0, dirty: 1, changedAt: new Date().toISOString() });
      }
      if (c.server) await store.docs.put(c.server);
      else await store.docs.delete(id);
    }
    await store.conflicts.delete(id);
  });
  return neueId;
}

/** Upload queued own entries and refresh the offline cache for this server generation. */
export function syncLibrary(store: LocalStore, fetcher: Fetcher = fetch): Promise<number> {
  const signal = store.syncSignal;
  return serial(store, () => syncLibraryOnce(store, fetcher, signal));
}

async function syncLibraryOnce(store: LocalStore, fetcher: Fetcher, signal: AbortSignal): Promise<number> {
  let total = 0;
  const pull = async () => {
    let since = await store.getMeta<number>('libCursor', 0);
    let resets = 0;
    for (;;) {
      stillActive(signal);
      const res = await fetcher(`/api/library-changes?since=${since}&limit=1000`, { headers: headers(store), signal });
      if (!res.ok) throw new Error(`Bibliothek: HTTP ${res.status}`);
      const body = (await res.json()) as { entries: LibraryEntry[]; cursor: number; more: boolean; stand?: string };
      stillActive(signal);
      const knownStand = await store.getMeta<string>('libStand', '');
      const reset = await store.getMeta<number>('libReset', 0) === 1
        || !!(body.stand && knownStand && body.stand !== knownStand)
        || !!(body.stand && !knownStand && since > 0);
      if (reset) {
        if (++resets > 2) throw new Error('Bibliothek: Datenstand hat sich erneut geändert');
        await store.transaction('rw', store.library, store.meta, async () => {
          stillActive(signal);
          await store.library.filter((e) => e.dirty !== 1).delete();
          await store.setMeta('libCursor', 0);
          await store.setMeta('libReset', 0);
          if (body.stand) await store.setMeta('libStand', body.stand);
        });
        if (since !== 0) { since = 0; continue; }
      }
      await store.transaction('rw', store.library, store.meta, async () => {
        stillActive(signal);
        for (const e of body.entries) {
          if ((await store.library.get(e.id))?.dirty === 1) continue;
          await store.library.put({ id: e.id, system: e.system, kind: e.kind, name: e.name, entry: e, dirty: 0 });
        }
        await store.setMeta('libCursor', Math.max(await store.getMeta<number>('libCursor', 0), body.cursor));
        if (body.stand) await store.setMeta('libStand', body.stand);
      });
      total += body.entries.length;
      since = body.cursor;
      if (!body.more) break;
    }
  };
  await pull();
  const pending = await store.library.where('dirty').equals(1).toArray();
  for (const sent of pending) {
    stillActive(signal);
    const res = await fetcher(`/api/library/${encodeURIComponent(sent.id)}`, {
      method: 'PUT', headers: headers(store), signal, body: JSON.stringify(sent.entry),
    });
    if (!res.ok) throw new Error(`Bibliothek hochladen: HTTP ${res.status}`);
    stillActive(signal);
    await store.transaction('rw', store.library, async () => {
      const current = await store.library.get(sent.id);
      if (current?.dirty === 1 && current.changedAt === sent.changedAt) await store.library.put({ ...current, dirty: 0 });
    });
  }
  if (pending.length) await pull();
  return total;
}
