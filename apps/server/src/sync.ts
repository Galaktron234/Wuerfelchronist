import { z } from 'zod';
import { datenstand, nextSeq, type DB } from './db/database';

/**
 * Abgleich zwischen Browser (offline) und Server.
 *
 * Jedes Dokument hat eine Version. Der Browser schickt Änderungen mit der Version, auf der
 * sie beruhen (baseVersion). Passt sie zur Serverversion, wird übernommen und die Version
 * erhöht. Passt sie nicht, hat jemand anderes das Dokument inzwischen geändert: Der Server
 * übernimmt nichts und schickt seine Fassung zurück, damit der SL in der App wählen kann.
 * Danach holt der Browser alle Änderungen seit seinem letzten Stand (Cursor).
 */

export const SyncChange = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  system: z.string().nullable().optional(),
  parentId: z.string().nullable().optional(),
  /** 0 = neues Dokument. */
  baseVersion: z.number().int().min(0),
  data: z.record(z.string(), z.unknown()),
  deleted: z.boolean().default(false),
  changedAt: z.string(),
});
export type SyncChange = z.infer<typeof SyncChange>;

export const SyncRequest = z.object({
  deviceId: z.string().min(1),
  cursor: z.number().int().min(0),
  /** Datenstand, mit dem der Browser zuletzt abgeglichen hat (fehlt beim ersten Mal). */
  stand: z.string().optional(),
  changes: z.array(SyncChange).max(5000),
});

export interface ServerDoc {
  id: string;
  type: string;
  system: string | null;
  parentId: string | null;
  version: number;
  data: Record<string, unknown>;
  deleted: boolean;
  updatedAt: string;
}

export interface SyncResponse {
  accepted: { id: string; version: number }[];
  conflicts: { id: string; server: ServerDoc | null; reason: 'version' | 'fremd' }[];
  /** Alle Dokumente, die sich seit dem Cursor geändert haben. */
  pull: ServerDoc[];
  cursor: number;
  stand: string;
  /**
   * Der Server wurde auf eine Sicherung zurückgesetzt (oder ist neu): Nichts wurde übernommen.
   * Der Browser holt alles neu und lädt danach seine neueren Fassungen wieder hoch.
   */
  neuAufgesetzt?: boolean;
}

interface DocRow {
  id: string;
  owner_id: string;
  type: string;
  system: string | null;
  parent_id: string | null;
  version: number;
  data: string;
  deleted: number;
  updated_at: string;
  seq: number;
}

const toDoc = (r: DocRow): ServerDoc => ({
  id: r.id,
  type: r.type,
  system: r.system,
  parentId: r.parent_id,
  version: r.version,
  data: JSON.parse(r.data) as Record<string, unknown>,
  deleted: r.deleted === 1,
  updatedAt: r.updated_at,
});

export function sync(db: DB, ownerId: string, req: z.infer<typeof SyncRequest>): SyncResponse {
  return db.transaction((): SyncResponse => {
    const stand = datenstand(db);
    const seqJetzt = (db.prepare('SELECT value FROM seq WHERE id = 1').get() as { value: number }).value;
    if ((req.stand !== undefined && req.stand !== stand) || req.cursor > seqJetzt) {
      return { accepted: [], conflicts: [], pull: [], cursor: req.cursor, stand, neuAufgesetzt: true };
    }
    const accepted: SyncResponse['accepted'] = [];
    const conflicts: SyncResponse['conflicts'] = [];
    const get = db.prepare('SELECT * FROM documents WHERE id = ?');
    for (const c of req.changes) {
      const row = get.get(c.id) as DocRow | undefined;
      if (row && row.owner_id !== ownerId) {
        // Jeder SL sieht nur seine eigenen Abenteuer.
        conflicts.push({ id: c.id, server: null, reason: 'fremd' });
        continue;
      }
      const currentVersion = row?.version ?? 0;
      if (c.baseVersion !== currentVersion) {
        conflicts.push({ id: c.id, server: row ? toDoc(row) : null, reason: 'version' });
        continue;
      }
      const version = currentVersion + 1;
      const seq = nextSeq(db);
      db.prepare(
        `INSERT INTO documents (id, owner_id, type, system, parent_id, version, data, deleted, updated_at, updated_by_device, seq)
         VALUES (@id, @owner, @type, @system, @parent, @version, @data, @deleted, @updatedAt, @device, @seq)
         ON CONFLICT(id) DO UPDATE SET type=excluded.type, system=excluded.system, parent_id=excluded.parent_id,
           version=excluded.version, data=excluded.data, deleted=excluded.deleted, updated_at=excluded.updated_at,
           updated_by_device=excluded.updated_by_device, seq=excluded.seq`,
      ).run({
        id: c.id,
        owner: ownerId,
        type: c.type,
        system: c.system ?? null,
        parent: c.parentId ?? null,
        version,
        data: JSON.stringify(c.data),
        deleted: c.deleted ? 1 : 0,
        updatedAt: c.changedAt,
        device: req.deviceId,
        seq,
      });
      accepted.push({ id: c.id, version });
    }
    const rows = db
      .prepare('SELECT * FROM documents WHERE owner_id = ? AND seq > ? ORDER BY seq')
      .all(ownerId, req.cursor) as DocRow[];
    const cursor = rows.length > 0 ? rows.at(-1)!.seq : req.cursor;
    return { accepted, conflicts, pull: rows.map(toDoc), cursor, stand };
  })();
}
