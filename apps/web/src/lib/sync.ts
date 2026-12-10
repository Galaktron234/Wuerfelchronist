import { SYNC_MAX_BYTES, SYNC_MAX_CHANGES, type LibraryEntry, type ParentConflict, type SyncConflictReason } from '@wuerfelchronist/shared';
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
  conflicts: { id: string; server: ServerDoc | null; reason: SyncConflictReason; parent?: ParentConflict }[];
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

const encoder = new TextEncoder();
const unchangedConflict = (doc: LocalDoc, conflict: Conflict | undefined) => conflict?.local.changedAt === doc.changedAt
  && conflict.local.version === doc.version && conflict.local.parentId === doc.parentId;

/** Creation/restoration is parent-first; deletion is child-first, also across batches. */
function uploadOrder(docs: LocalDoc[]): string[] {
  const sort = (items: LocalDoc[], parentsFirst: boolean) => {
    const ids = new Set(items.map((d) => d.id));
    const edges = new Map<string, string[]>();
    const incoming = new Map(items.map((d) => [d.id, 0]));
    for (const d of items) if (d.parentId && ids.has(d.parentId)) {
      const from = parentsFirst ? d.parentId : d.id;
      const to = parentsFirst ? d.id : d.parentId;
      if (!edges.has(from)) edges.set(from, []);
      edges.get(from)!.push(to);
      incoming.set(to, incoming.get(to)! + 1);
    }
    const ready = items.filter((d) => incoming.get(d.id) === 0).map((d) => d.id);
    for (let i = 0; i < ready.length; i++) for (const id of edges.get(ready[i]!) ?? []) {
      incoming.set(id, incoming.get(id)! - 1);
      if (incoming.get(id) === 0) ready.push(id);
    }
    // Invalid cycles still reach the server once and become visible conflicts.
    return [...ready, ...items.filter((d) => incoming.get(d.id)! > 0).map((d) => d.id)];
  };
  return [...sort(docs.filter((d) => !d.deleted), true), ...sort(docs.filter((d) => d.deleted), false)];
}

async function syncDocumentsOnce(store: LocalStore, fetcher: Fetcher, signal: AbortSignal, versuch = 0): Promise<SyncOutcome> {
  stillActive(signal);
  const pending = await store.docs.where('dirty').equals(1).toArray();
  const ids = uploadOrder(pending);
  const deviceId = await store.deviceId();
  const outcome = { sent: 0, accepted: 0, pulled: 0, conflicts: 0 };
  let offset = 0;
  let requested = false;
  while (offset < ids.length || !requested) {
    stillActive(signal);
    const cursor = await store.getMeta<number>('docCursor', 0);
    const stand = await store.getMeta<string>('docStand', '');
    const prefix = `${JSON.stringify({ deviceId, cursor, ...(stand ? { stand } : {}) }).slice(0, -1)},"changes":[`;
    const suffix = ']}';
    const envelopeBytes = encoder.encode(prefix + suffix).byteLength;
    let bytes = envelopeBytes;
    const dirty: LocalDoc[] = [];
    const changes: string[] = [];
    const chunkIds = ids.slice(offset, offset + SYNC_MAX_CHANGES);
    const [current, conflicts] = await Promise.all([store.docs.bulkGet(chunkIds), store.conflicts.bulkGet(chunkIds)]);
    for (let i = 0; i < current.length; i++) {
      stillActive(signal);
      const d = current[i];
      if (!d || d.dirty !== 1 || unchangedConflict(d, conflicts[i])) { offset++; continue; }
      const json = JSON.stringify({ id: d.id, type: d.type, system: d.system, parentId: d.parentId, baseVersion: d.version,
        data: d.data, deleted: d.deleted, changedAt: d.changedAt });
      const size = encoder.encode(json).byteLength;
      if (envelopeBytes + size > SYNC_MAX_BYTES) {
        await store.transaction('rw', store.docs, store.conflicts, async () => {
          const local = await store.docs.get(d.id);
          if (local?.dirty === 1 && local.changedAt === d.changedAt) {
            await store.conflicts.put({ id: d.id, local, server: conflicts[i]?.server ?? null, reason: 'groesse', bytes: envelopeBytes + size });
          }
        });
        outcome.conflicts++;
        offset++;
        continue;
      }
      const nextBytes = bytes + size + (changes.length ? 1 : 0);
      if (nextBytes > SYNC_MAX_BYTES) break;
      bytes = nextBytes;
      dirty.push(d);
      changes.push(json);
      offset++;
    }
    if (!dirty.length && requested) continue;
    const res = await fetcher('/api/sync', { method: 'POST', headers: headers(store), signal, body: prefix + changes.join(',') + suffix });
    if (!res.ok) throw new Error(`Abgleich fehlgeschlagen: HTTP ${res.status}`);
    const body = (await res.json()) as SyncResponse;
    requested = true;
    stillActive(signal);
    if (body.neuAufgesetzt) {
      if (versuch > 0) throw new Error('Abgleich: Server meldet erneut einen neuen Datenstand');
      await neuAbgleichen(store, fetcher, signal);
      return syncDocumentsOnce(store, fetcher, signal, versuch + 1);
    }

    const gesendet = new Map(dirty.map((d) => [d.id, d.changedAt]));
    const seitdemGeaendert = (d: LocalDoc | undefined) => !!d && d.dirty === 1 && gesendet.has(d.id) && d.changedAt !== gesendet.get(d.id);
    const acceptedIds = new Set(body.accepted.map((a) => a.id));
    const conflictedIds = new Set(body.conflicts.map((c) => c.id));
    await store.transaction('rw', store.docs, store.conflicts, store.meta, async () => {
      stillActive(signal);
      const currentStand = await store.getMeta<string>('docStand', '');
      if (body.stand && currentStand && currentStand !== stand && currentStand !== body.stand)
        throw new Error('Abgleich: veraltete Antwort nach Wiederherstellung');
      for (const a of body.accepted) {
        const d = await store.docs.get(a.id);
        if (d && d.version <= a.version) {
          await store.docs.put({ ...d, version: a.version, dirty: seitdemGeaendert(d) ? 1 : 0 });
          await store.conflicts.delete(a.id);
        }
      }
      for (const c of body.conflicts) {
        const local = await store.docs.get(c.id);
        if (local?.dirty === 1 && (!c.server || c.server.version >= local.version)) {
          await store.conflicts.put({ id: c.id, local, server: c.server ? fromServer(c.server) : null, reason: c.reason, ...(c.parent ? { parent: c.parent } : {}) });
        }
      }
      for (const s of body.pull) {
        const local = await store.docs.get(s.id);
        if (local && local.version > s.version) continue;
        const accepted = acceptedIds.has(s.id);
        if (accepted && seitdemGeaendert(local)) continue;
        if (local?.dirty === 1 && !accepted) {
          if (s.version > local.version && !conflictedIds.has(s.id)) {
            const previous = await store.conflicts.get(s.id);
            await store.conflicts.put({ id: s.id, local, server: fromServer(s), reason: previous?.reason ?? 'version',
              ...(previous?.parent ? { parent: previous.parent } : {}), ...(previous?.bytes ? { bytes: previous.bytes } : {}) });
          }
          continue;
        }
        await store.docs.put(fromServer(s));
      }
      await store.setMeta('docCursor', Math.max(await store.getMeta<number>('docCursor', 0), body.cursor));
      if (body.stand) await store.setMeta('docStand', body.stand);
    });
    outcome.sent += dirty.length;
    outcome.accepted += body.accepted.length;
    outcome.pulled += body.pull.length;
    outcome.conflicts += body.conflicts.length;
  }
  return outcome;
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
  await store.transaction('rw', store.docs, store.conflicts, store.meta, async () => {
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
    await store.conflicts.clear();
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

/** Parent kinds used by the document editors; roots may be recovered without a parent. */
export function conflictParentType(doc: LocalDoc, originalParent?: LocalDoc): string | null {
  if (doc.type === 'kampagne' || doc.type === 'held') return null;
  if (doc.type === 'abenteuer') return 'kampagne';
  return originalParent?.type ?? 'abenteuer';
}

/** Retains the latest local contents while moving an orphan to a usable parent. */
export async function resolveParentConflict(store: LocalStore, id: string, parentId: string | null): Promise<void> {
  await store.transaction('rw', store.docs, store.conflicts, async () => {
    const conflict = await store.conflicts.get(id);
    const local = await store.docs.get(id);
    if (!conflict || conflict.reason !== 'parent' || !local || local.deleted) throw new Error('konflikt-geaendert');
    const original = local.parentId ? await store.docs.get(local.parentId) : undefined;
    const expectedType = conflictParentType(local, original);
    const parent = parentId ? await store.docs.get(parentId) : undefined;
    if (expectedType === null ? parentId !== null : !parent || parent.deleted || parent.type !== expectedType || parent.system !== local.system)
      throw new Error('ungueltiges-ziel');
    const visited = new Set([id]);
    let ancestor = parent;
    while (ancestor) {
      if (ancestor.deleted || visited.has(ancestor.id)) throw new Error('ungueltiges-ziel');
      visited.add(ancestor.id);
      if (!ancestor.parentId) break;
      ancestor = await store.docs.get(ancestor.parentId);
      if (!ancestor) throw new Error('ungueltiges-ziel');
    }
    await store.saveDoc({ ...local, parentId });
    await store.conflicts.delete(id);
  });
}

/**
 * Konflikt lösen:
 * - lokal: eigene Fassung behalten (überschreibt den Server beim nächsten Abgleich)
 * - server: Fassung vom Server übernehmen
 * - kopie: beide behalten; die eigene Fassung wird als Kopie mit neuer ID gespeichert
 * - verwerfen: eigene Fassung verwerfen (Server-Fassung, falls vorhanden, bleibt)
 */
export async function resolveConflict(store: LocalStore, id: string, keep: KonfliktWahl, kopieZusatz = ' (Kopie)'): Promise<string | null> {
  let neueId: string | null = null;
  await store.transaction('rw', store.docs, store.conflicts, async () => {
    const c = await store.conflicts.get(id);
    if (!c) return;
    const local = await store.docs.get(id) ?? c.local;
    if (c.reason === 'parent' && (keep === 'lokal' || keep === 'kopie')) throw new Error('ziel-erforderlich');
    if (c.reason === 'groesse' && keep === 'lokal') {
      // Retry the same version after editing; never pretend the server has no copy.
      await store.conflicts.delete(id);
      return;
    }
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

/** Permanent entry failures do not prevent unrelated library changes from syncing. */
export class LibraryUploadError extends Error {
  constructor(readonly failures: { id: string; name: string; status: number }[]) {
    super(`Bibliothek: Diese Einträge bleiben lokal: ${failures.map((f) => `${f.name || f.id} (${f.id}, HTTP ${f.status})`).join('; ')}`);
    this.name = 'LibraryUploadError';
  }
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
  const failures: { id: string; name: string; status: number }[] = [];
  for (const sent of pending) {
    stillActive(signal);
    const res = await fetcher(`/api/library/${encodeURIComponent(sent.id)}`, {
      method: 'PUT', headers: headers(store), signal, body: JSON.stringify(sent.entry),
    });
    if (!res.ok) {
      const error = res.status === 409 ? await res.json().catch(() => ({})) as { error?: string } : undefined;
      const permanent = [400, 403, 413].includes(res.status) || error?.error === 'regeldaten-schreibgeschuetzt';
      if (!permanent) throw new Error(`Bibliothek hochladen: HTTP ${res.status}`);
      failures.push({ id: sent.id, name: sent.name, status: res.status });
      continue;
    }
    stillActive(signal);
    await store.transaction('rw', store.library, async () => {
      const current = await store.library.get(sent.id);
      if (current?.dirty === 1 && current.changedAt === sent.changedAt) await store.library.put({ ...current, dirty: 0 });
    });
  }
  if (pending.length) await pull();
  if (failures.length) throw new LibraryUploadError(failures);
  return total;
}
