import { normalizeLibraryEntry, type LibraryEntry, type ParentConflict, type SyncConflictReason, type SystemId } from '@wuerfelchronist/shared';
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
  reason: SyncConflictReason | 'groesse';
  parent?: ParentConflict;
  /** UTF-8 request size for a single document that cannot be uploaded. */
  bytes?: number;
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

  constructor(name: string, readonly accountId?: string) {
    super(name);
    this.version(1).stores({
      docs: 'id, type, parentId, dirty',
      conflicts: 'id',
      library: 'id, [system+kind], system, name, dirty',
      meta: 'key',
      audio: '++id, sitzungId, aufnahmeId',
      wuerfelsaetze: 'id, heldId',
    });
  }

  get syncSignal(): AbortSignal { return this.syncController.signal; }
  pauseSync(): void { this.syncController.abort(); }
  resumeSync(): void { if (this.syncController.signal.aborted) this.syncController = new AbortController(); }

  /** Persist before attempting the network, so offline imports remain recoverable. */
  async saveLibrary(entry: LibraryEntry): Promise<void> {
    entry = normalizeLibraryEntry(entry);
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
      // Callers clear input only after this promise resolves. A removed target
      // must not look like a successful save or revive a deleted document.
      if (!d || d.deleted) throw new Error('Das Dokument ist nicht mehr verfügbar.');
      await this.saveDoc({ ...d, data: change(d.data) });
    });
  }

  pendingCount(): Promise<number> {
    return Promise.all([this.docs.where('dirty').equals(1).count(), this.library.where('dirty').equals(1).count()])
      .then(([docs, library]) => docs + library);
  }
}

// The identity database holds only the cached login for offline startup.
const identities = new Dexie('wuerfelchronist-konten');
identities.version(1).stores({ meta: 'key' });
const identityMeta = identities.table<Meta, string>('meta');
const accounts = new Map<string, LocalStore>();
export const accountStoreName = (id: string) => `wuerfelchronist-konto-${encodeURIComponent(id)}`;
const forAccount = (id: string) => {
  let value = accounts.get(id);
  if (!value) { value = new LocalStore(accountStoreName(id), id); accounts.set(id, value); }
  return value;
};

/** Initialized only after login (online or cached); no account-independent document store. */
export let store: LocalStore;

export async function rememberedUser(): Promise<string> {
  return String((await identityMeta.get('user'))?.value ?? '');
}

export async function rememberUser(json: string): Promise<void> {
  await identityMeta.put({ key: 'user', value: json });
}

/** A late logout must not forget a different account signed in by another tab. */
export async function forgetUser(accountId: string): Promise<void> {
  await identities.transaction('rw', identityMeta, async () => {
    const saved = await identityMeta.get('user');
    if (!saved) return;
    try {
      const user: unknown = JSON.parse(String(saved.value));
      if (user && typeof user === 'object' && 'id' in user && typeof user.id === 'string' && user.id !== accountId) return;
    } catch { /* An invalid cached identity cannot be used for offline login. */ }
    await identityMeta.delete('user');
  });
}

export async function activateAccountStore(id: string): Promise<LocalStore> {
  const target = forAccount(id);
  if (!target.isOpen()) await target.open();
  store?.pauseSync();
  target.resumeSync();
  store = target;
  return target;
}
