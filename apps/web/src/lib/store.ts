import type { LibraryEntry, SystemId } from '@slz/shared';
import Dexie, { type Table } from 'dexie';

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

  constructor(name = 'sl-zentrale') {
    super(name);
    this.version(1).stores({
      docs: 'id, type, parentId, dirty',
      conflicts: 'id',
      library: 'id, [system+kind], system, name',
      meta: 'key',
    });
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
    const existing = await this.docs.get(doc.id);
    const next: LocalDoc = {
      ...doc,
      version: existing?.version ?? doc.version ?? 0,
      dirty: 1,
      changedAt: new Date().toISOString(),
    };
    await this.docs.put(next);
    return next;
  }

  pendingCount(): Promise<number> {
    return this.docs.where('dirty').equals(1).count();
  }
}

export const store = new LocalStore();
