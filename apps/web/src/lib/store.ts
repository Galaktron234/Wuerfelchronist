import type { LibraryEntry, SystemId } from '@wuerfelchronist/shared';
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

export async function activateAccountStore(id: string): Promise<LocalStore> {
  const target = forAccount(id);
  if (!target.isOpen()) await target.open();
  store?.pauseSync();
  target.resumeSync();
  store = target;
  return target;
}
