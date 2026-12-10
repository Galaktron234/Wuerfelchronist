import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, type DB } from '../src/db/database';
import { sync, SyncRequest, type SyncChange } from '../src/sync';

let db: DB;
beforeEach(() => {
  db = openDatabase(':memory:');
  const insert = db.prepare('INSERT INTO users (id, username, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)');
  for (const id of ['alice', 'bob']) insert.run(id, id, id, 'unused', '2026-12-10');
});
afterEach(() => db.close());
const doc = (id: string, parentId: string | null = null, baseVersion = 0, deleted = false): SyncChange => ({
  id, type: id.startsWith('scene') ? 'szene' : 'abenteuer', system: 'dsa5', parentId, baseVersion, deleted,
  data: { name: id }, changedAt: '2026-12-10T00:00:00Z',
});
const upload = (changes: SyncChange[], owner = 'alice') => sync(db, owner, SyncRequest.parse({ deviceId: owner, cursor: 0, changes }));

describe('Eltern im wirksamen Abgleich-Stand', () => {
  it('akzeptiert einen neuen Elternbaum unabhängig von der Reihenfolge des Imports', () => {
    const r = upload([doc('scene', 'adventure'), doc('adventure', 'campaign'), doc('campaign')]);
    expect(r.conflicts).toEqual([]);
    expect(r.accepted).toHaveLength(3);
  });

  it('bewahrt ein nach fremder Löschung offline angelegtes Kind als Konflikt', () => {
    upload([doc('adventure')]);
    upload([doc('adventure', null, 1, true)]);
    const r = upload([doc('scene-offline', 'adventure')]);
    expect(r.accepted).toEqual([]);
    expect(r.conflicts).toEqual([{ id: 'scene-offline', server: null, reason: 'parent', parent: { id: 'adventure', reason: 'geloescht' } }]);
    expect(db.prepare('SELECT id FROM documents WHERE id = ?').get('scene-offline')).toBeUndefined();
  });

  it('prüft fehlende und fremde Eltern, ohne deren Daten offenzulegen', () => {
    upload([doc('private-bob')], 'bob');
    const r = upload([doc('scene-missing', 'missing'), doc('scene-foreign', 'private-bob')]);
    expect(r.accepted).toEqual([]);
    expect(r.conflicts).toEqual([
      { id: 'scene-missing', server: null, reason: 'parent', parent: { id: 'missing', reason: 'fehlt' } },
      { id: 'scene-foreign', server: null, reason: 'parent', parent: { id: 'private-bob', reason: 'fremd' } },
    ]);
  });

  it('erlaubt die Wiederherstellung eines Elternteils zusammen mit neuen Kindern', () => {
    upload([doc('adventure')]);
    upload([doc('adventure', null, 1, true)]);
    const r = upload([doc('scene', 'adventure'), doc('adventure', null, 2)]);
    expect(r.conflicts).toEqual([]);
    expect(r.accepted).toHaveLength(2);
  });

  it('verwendet bei abgewiesener Elternänderung weiterhin den gültigen Serverstand', () => {
    upload([doc('adventure')]);
    const r = upload([doc('scene', 'adventure'), doc('adventure', null, 99, true)]);
    expect(r.accepted).toEqual([{ id: 'scene', version: 1 }]);
    expect(r.conflicts[0]?.reason).toBe('version');
  });

  it('erkennt Zyklen und gelöschte Vorfahren', () => {
    expect(upload([doc('a', 'b'), doc('b', 'a')]).conflicts.every((c) => c.parent?.reason === 'zyklus')).toBe(true);
    upload([doc('root'), doc('adventure', 'root')]);
    // Ein verwaister Altstand aus einer früheren Programmversion.
    db.prepare('UPDATE documents SET deleted = 1 WHERE id = ?').run('root');
    expect(upload([doc('scene', 'adventure')]).conflicts[0]?.parent).toEqual({ id: 'root', reason: 'geloescht' });
  });

  it('lehnt neue Kinder im selben Request wie die Elternlöschung ab', () => {
    upload([doc('adventure')]);
    const r = upload([doc('scene', 'adventure'), doc('adventure', null, 1, true)]);
    expect(r.accepted).toEqual([{ id: 'adventure', version: 2 }]);
    expect(r.conflicts[0]?.parent?.reason).toBe('geloescht');
  });

  it('verhindert die umgekehrte Reihenfolge: fremdes neues Kind vor veralteter Elternlöschung', () => {
    upload([doc('campaign'), doc('adventure', 'campaign')]);
    upload([doc('scene-new-on-other-device', 'adventure')]);
    const r = upload([doc('campaign', null, 1, true), doc('adventure', 'campaign', 1, true)]);
    expect(r.accepted).toEqual([]);
    expect(r.conflicts.map((c) => c.id).sort()).toEqual(['adventure', 'campaign']);
    expect(r.conflicts.every((c) => c.parent?.reason === 'kinder')).toBe(true);
    expect(r.pull.every((d) => !d.deleted)).toBe(true);
  });

  it('löscht einen vollständig bekannten Baum atomar in beliebiger Reihenfolge', () => {
    upload([doc('campaign'), doc('adventure', 'campaign'), doc('scene', 'adventure')]);
    const r = upload([doc('campaign', null, 1, true), doc('adventure', 'campaign', 1, true), doc('scene', 'adventure', 1, true)]);
    expect(r.conflicts).toEqual([]);
    expect(r.pull.every((d) => d.deleted)).toBe(true);
  });

  it('erlaubt ein Verschieben vor der Löschung des bisherigen Elternteils', () => {
    upload([doc('old'), doc('scene', 'old')]);
    const r = upload([doc('old', null, 1, true), doc('scene', 'new', 1), doc('new')]);
    expect(r.conflicts).toEqual([]);
    expect(r.accepted).toHaveLength(3);
  });

  it('verwirft mehrdeutige doppelte IDs vor der Transaktion', () => {
    expect(SyncRequest.safeParse({ deviceId: 'x', cursor: 0, changes: [doc('a'), doc('a', null, 1, true)] }).success).toBe(false);
  });
});
