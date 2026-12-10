import { z } from 'zod';
import { SYNC_MAX_CHANGES, type ParentConflict, type SyncConflictReason } from '@wuerfelchronist/shared';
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
  changes: z.array(SyncChange).max(SYNC_MAX_CHANGES).superRefine((changes, ctx) => {
    const ids = new Set<string>();
    changes.forEach((c, i) => {
      if (ids.has(c.id)) ctx.addIssue({ code: 'custom', message: 'Doppelte Dokument-ID', path: [i, 'id'] });
      ids.add(c.id);
    });
  }),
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
  conflicts: { id: string; server: ServerDoc | null; reason: SyncConflictReason; parent?: ParentConflict }[];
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
    const rowsById = new Map<string, DocRow | undefined>();
    const rowFor = (id: string) => {
      if (!rowsById.has(id)) rowsById.set(id, get.get(id) as DocRow | undefined);
      return rowsById.get(id);
    };
    // Validate against the whole request. A newly imported parent may follow its child.
    const candidates = new Map<string, SyncChange>();
    for (const c of req.changes) {
      const row = rowFor(c.id);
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
      candidates.set(c.id, c);
    }

    const ancestry = new Map<string, ParentConflict | null>();
    const parentProblem = (id: string): ParentConflict | null => {
      const path = new Set<string>();
      let next: string | null = id;
      let problem: ParentConflict | null = null;
      while (next !== null) {
        if (path.has(next)) { problem = { id: next, reason: 'zyklus' }; break; }
        if (ancestry.has(next)) { problem = ancestry.get(next)!; break; }
        path.add(next);
        const change = candidates.get(next);
        const row: DocRow | undefined = change ? undefined : rowFor(next);
        if (!change && !row) { problem = { id: next, reason: 'fehlt' }; break; }
        if (row && row.owner_id !== ownerId) { problem = { id: next, reason: 'fremd' }; break; }
        if (change?.deleted || row?.deleted) { problem = { id: next, reason: 'geloescht' }; break; }
        next = change ? (change.parentId ?? null) : row!.parent_id;
      }
      for (const part of path) ancestry.set(part, problem);
      return problem;
    };
    const problems = new Map<string, ParentConflict>();
    for (const c of candidates.values()) {
      const problem = c.deleted ? null : parentProblem(c.id);
      if (problem) problems.set(c.id, problem);
    }

    // A stale device must not hide children another device has already uploaded.
    // Live moves are applied first; remaining children must be deleted in this batch.
    const deletions = new Set([...candidates.values()].filter((c) => c.deleted).map((c) => c.id));
    if (deletions.size) {
      const children = new Map<string, Set<string>>();
      const childRows = db.prepare('SELECT id, parent_id FROM documents WHERE owner_id = ? AND deleted = 0 AND parent_id IS NOT NULL')
        .all(ownerId) as { id: string; parent_id: string }[];
      const addChild = (parent: string, id: string) => {
        if (!children.has(parent)) children.set(parent, new Set());
        children.get(parent)!.add(id);
      };
      for (const row of childRows) addChild(row.parent_id, row.id);
      for (const c of candidates.values()) {
        if (c.deleted || problems.has(c.id)) continue;
        const old = rowFor(c.id);
        if (old?.parent_id) children.get(old.parent_id)?.delete(c.id);
        if (c.parentId) addChild(c.parentId, c.id);
      }
      const blocked: { id: string; child: string }[] = [];
      for (const id of deletions) {
        const child = [...(children.get(id) ?? [])].find((c) => !deletions.has(c));
        if (child) blocked.push({ id, child });
      }
      for (let i = 0; i < blocked.length; i++) {
        const { id, child } = blocked[i]!;
        if (!deletions.delete(id)) continue;
        problems.set(id, { id: child, reason: 'kinder' });
        const old = rowFor(id);
        if (old && !old.deleted && old.parent_id && deletions.has(old.parent_id)) blocked.push({ id: old.parent_id, child: id });
      }
    }

    for (const c of candidates.values()) {
      const row = rowFor(c.id);
      const problem = problems.get(c.id);
      if (problem) {
        conflicts.push({ id: c.id, server: row ? toDoc(row) : null, reason: 'parent', parent: problem });
        continue;
      }
      const version = (row?.version ?? 0) + 1;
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
