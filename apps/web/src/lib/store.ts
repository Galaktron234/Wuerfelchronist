import type { ExportDoc, LibraryEntry, SystemId } from '@slz/shared';
import Dexie, { type Table } from 'dexie';
import type { WuerfelSatz } from './wuerfel/saetze';

/**
 * Lokaler Speicher im Browser. Alles, was der SL am Tisch braucht, liegt hier,
 * damit eine Sitzung ohne Internet läuft. Änderungen werden als "dirty" markiert
 * und beim nächsten Abgleich zum Server geschickt.
 */

export interface LocalDoc {
  id: string;
  type: string;
  system: string | null;
  parentId: string | null;
  /** Serverversion, auf der der lokale Stand beruht (0 = nie hochgeladen). */
  version: number;
  data: Record<string, unknown>;
  deleted: boolean;
  /** 1 = lokal geändert und noch nicht abgeglichen (Zahl, damit Dexie darauf indizieren kann). */
  dirty: 0 | 1;
  changedAt: string;
}

export interface Conflict {
  id: string;
  local: LocalDoc;
  server: LocalDoc | null;
  reason: 'version' | 'fremd';
}

export interface LocalLibraryEntry {
  id: string;
  system: SystemId;
  kind: string;
  name: string;
  entry: LibraryEntry;
  /** Own entries awaiting a successful upload. Rule data is always clean. */
  dirty?: 0 | 1;
  changedAt?: string;
}

/** Teil einer Audioaufnahme. Bleibt nur auf diesem Gerät und wird nie abgeglichen. */
export interface AudioTeil {
  id?: number;
  sitzungId: string;
  aufnahmeId: string;
  nr: number;
  start: string;
  mime: string;
  blob: Blob;
}

interface Meta {
  key: string;
  value: string | number;
}

export class LocalStore extends Dexie {
  docs!: Table<LocalDoc, string>;
  conflicts!: Table<Conflict, string>;
  library!: Table<LocalLibraryEntry, string>;
  meta!: Table<Meta, string>;
  audio!: Table<AudioTeil, number>;
  /** Registrierte Würfel mit angelernten Seiten; nur auf diesem Gerät. */
  wuerfelsaetze!: Table<WuerfelSatz, string>;
  private syncController = new AbortController();

  constructor(name = 'sl-zentrale', readonly accountId?: string) {
    super(name);
    this.version(1).stores({
      docs: 'id, type, parentId, dirty',
      conflicts: 'id',
      library: 'id, [system+kind], system, name',
      meta: 'key',
    });
    this.version(2).stores({ audio: '++id, sitzungId, aufnahmeId' });
    this.version(3).stores({ wuerfelsaetze: 'id, heldId' });
    this.version(4).stores({ library: 'id, [system+kind], system, name, dirty' }).upgrade(async (tx) => {
      await tx.table('library').toCollection().modify({ dirty: 0 });
    });
  }

  get syncSignal(): AbortSignal { return this.syncController.signal; }
  pauseSync(): void { this.syncController.abort(); }
  resumeSync(): void { if (this.syncController.signal.aborted) this.syncController = new AbortController(); }

  /** Persist before attempting the network, so offline imports remain recoverable. */
  async saveLibrary(entry: LibraryEntry): Promise<void> {
    await this.library.put({ id: entry.id, system: entry.system, kind: entry.kind, name: entry.name, entry,
      dirty: entry.origin === 'regeldaten' ? 0 : 1, changedAt: crypto.randomUUID() });
  }

  async getMeta<T extends string | number>(key: string, fallback: T): Promise<T> {
    return ((await this.meta.get(key))?.value as T | undefined) ?? fallback;
  }

  async setMeta(key: string, value: string | number): Promise<void> {
    await this.meta.put({ key, value });
  }

  async deviceId(): Promise<string> {
    let id = await this.getMeta<string>('deviceId', '');
    if (!id) {
      id = crypto.randomUUID();
      await this.setMeta('deviceId', id);
    }
    return id;
  }

  /** Lokale Änderung speichern. Wirkt sofort, auch offline. */
  async saveDoc(doc: Omit<LocalDoc, 'dirty' | 'changedAt' | 'version'> & { version?: number }): Promise<LocalDoc> {
    // In einer Transaktion, damit ein gleichzeitiger Abgleich die Version nicht zwischen Lesen und Schreiben ändert.
    return this.transaction('rw', this.docs, async () => {
      const existing = await this.docs.get(doc.id);
      const previousTime = existing ? Date.parse(existing.changedAt) : NaN;
      const next: LocalDoc = {
        ...doc,
        version: existing?.version ?? doc.version ?? 0,
        dirty: 1,
        // Also distinguish two edits within one clock tick (and a clock moved backwards).
        changedAt: new Date(Math.max(Date.now(), Number.isFinite(previousTime) ? previousTime + 1 : 0)).toISOString(),
      };
      await this.docs.put(next);
      return next;
    });
  }

  /** Lesen, ändern, schreiben als eine Transaktion: gleichzeitige Änderungen am selben Dokument gehen nicht verloren. */
  async updateDoc(id: string, change: (data: Record<string, unknown>) => Record<string, unknown>): Promise<void> {
    await this.transaction('rw', this.docs, async () => {
      const d = await this.docs.get(id);
      if (!d || d.deleted) return;
      await this.saveDoc({ ...d, data: change(d.data) });
    });
  }

  pendingCount(): Promise<number> {
    return Promise.all([this.docs.where('dirty').equals(1).count(), this.library.where('dirty').equals(1).count()])
      .then(([docs, library]) => docs + library);
  }
}

const legacyStore = new LocalStore();
const identities = new LocalStore('sl-zentrale-konten');
const accounts = new Map<string, LocalStore>();
export const accountStoreName = (id: string) => `sl-zentrale-konto-${encodeURIComponent(id)}`;
const forAccount = (id: string) => {
  let value = accounts.get(id);
  if (!value) { value = new LocalStore(accountStoreName(id), id); accounts.set(id, value); }
  return value;
};

/** Live ES-module binding; account views are remounted after switching this reference. */
export let store = legacyStore;

export async function rememberedUser(): Promise<string> {
  const saved = await identities.meta.get('user');
  return saved ? String(saved.value) : legacyStore.getMeta<string>('user', '');
}

export async function rememberUser(json: string): Promise<void> { await identities.setMeta('user', json); }

/** Legacy stores could already contain several accounts. Verify ownership before migration.
 * Unknown/offline-only drafts stay untouched in the legacy store; never upload them as a guess.
 */
async function migrateLegacy(target: LocalStore, fetcher: typeof fetch): Promise<void> {
  if (await target.getMeta<number>('legacyMigrated', 0)) return;
  const [docs, conflicts, library, audio, dice] = await Promise.all([
    legacyStore.docs.toArray(), legacyStore.conflicts.toArray(), legacyStore.library.toArray(),
    legacyStore.audio.toArray(), legacyStore.wuerfelsaetze.toArray(),
  ]);
  const owned = new Set<string>();
  if (docs.length) {
    try {
      const res = await fetcher('/api/sync', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-slz-account': target.accountId! },
        body: JSON.stringify({ deviceId: await target.deviceId(), cursor: 0, changes: [] }),
      });
      if (!res.ok) return;
      const body = await res.json() as { pull: { id: string }[] };
      for (const d of body.pull) owned.add(d.id);
    } catch { return; }
  }
  await target.transaction('rw', [target.docs, target.conflicts, target.library, target.audio, target.wuerfelsaetze, target.meta], async () => {
    for (const d of docs) if (owned.has(d.id) && !(await target.docs.get(d.id))) await target.docs.put(d);
    for (const c of conflicts) if (owned.has(c.id) && !(await target.conflicts.get(c.id))) await target.conflicts.put(c);
    for (const e of library) if (!(await target.library.get(e.id))) await target.library.put({ ...e, dirty: 0 });
    for (const a of audio) if (owned.has(a.sitzungId) && (a.id === undefined || !(await target.audio.get(a.id)))) await target.audio.put(a);
    for (const d of dice) if (d.heldId && owned.has(d.heldId) && !(await target.wuerfelsaetze.get(d.id))) await target.wuerfelsaetze.put(d);
    // Do not copy the old global cursors: they may belong to a different account.
    await target.setMeta('legacyMigrated', 1);
  });
  await identities.setMeta(`legacy-migrated:${target.accountId}`, JSON.stringify([...owned]));
  if (typeof localStorage !== 'undefined') {
    const selected = localStorage.getItem('slz.abenteuer');
    const key = `slz.${target.accountId}.abenteuer`;
    if (selected && owned.has(selected) && !localStorage.getItem(key)) localStorage.setItem(key, selected);
  }
}

export async function activateAccountStore(id: string, fetcher: typeof fetch = fetch): Promise<LocalStore> {
  store.pauseSync();
  const target = forAccount(id);
  await migrateLegacy(target, fetcher);
  target.resumeSync();
  store = target;
  return target;
}

async function unassignedLegacyDocs(): Promise<LocalDoc[]> {
  const verified = new Set<string>();
  const records = await identities.meta.filter((m) => m.key.startsWith('legacy-migrated:')).toArray();
  for (const record of records) {
    try { for (const id of JSON.parse(String(record.value)) as string[]) verified.add(id); } catch { /* retain uncertain records */ }
  }
  return legacyStore.docs.filter((d) => !d.deleted && !verified.has(d.id)).toArray();
}

export async function legacyRecoveryCount(): Promise<number> { return (await unassignedLegacyDocs()).length; }

/** Explicit device recovery only; never called by normal account synchronization. */
export async function legacyRecoveryData(): Promise<{ docs: ExportDoc[]; bibliothek: LibraryEntry[] }> {
  const docs = (await unassignedLegacyDocs()).map(({ id, type, system, parentId, data }) => ({ id, type, system, parentId, data }));
  const bibliothek = (await legacyStore.library.filter((e) => e.entry.origin !== 'regeldaten').toArray()).map((e) => e.entry);
  return { docs, bibliothek };
}
