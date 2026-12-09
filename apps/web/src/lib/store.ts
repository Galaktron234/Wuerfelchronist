import type { LibraryEntry, SystemId } from '@slz/shared';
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

  constructor(name = 'sl-zentrale') {
    super(name);
    this.version(1).stores({
      docs: 'id, type, parentId, dirty',
      conflicts: 'id',
      library: 'id, [system+kind], system, name',
      meta: 'key',
    });
    this.version(2).stores({ audio: '++id, sitzungId, aufnahmeId' });
    this.version(3).stores({ wuerfelsaetze: 'id, heldId' });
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
      const next: LocalDoc = {
        ...doc,
        version: existing?.version ?? doc.version ?? 0,
        dirty: 1,
        changedAt: new Date().toISOString(),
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
    return this.docs.where('dirty').equals(1).count();
  }
}

export const store = new LocalStore();
