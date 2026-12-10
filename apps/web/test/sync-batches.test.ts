import { afterEach, describe, expect, it } from 'vitest';
import { SYNC_MAX_BYTES, SYNC_MAX_CHANGES, type LibraryEntry } from '@wuerfelchronist/shared';
import { buildApp } from '../../server/src/app';
import { openDatabase } from '../../server/src/db/database';
import { LocalStore, type LocalDoc } from '../src/lib/store';
import { LibraryUploadError, resolveConflict, resolveParentConflict, syncDocuments, syncLibrary, type Fetcher } from '../src/lib/sync';

const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => { for (const close of cleanup.splice(0)) await close(); });
const doc = (id: string, parentId: string | null = null, type = 'szene'): LocalDoc => ({
  id, type, parentId, system: 'dsa5', version: 0, deleted: false, dirty: 1,
  data: { titel: id }, changedAt: '2026-12-10T00:00:00Z',
});

/** Real Fastify validation, body limit, SQLite versions and parent checks. */
function connection() {
  const db = openDatabase(':memory:');
  db.prepare('INSERT INTO users (id, username, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
    .run('alice', 'alice', 'Alice', 'unused', new Date().toISOString());
  db.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run('test-session', 'alice', new Date().toISOString(), new Date(Date.now() + 86400000).toISOString());
  const app = buildApp({ db });
  const store = new LocalStore(`sync-batch-${crypto.randomUUID()}`, 'alice');
  cleanup.push(async () => { await store.delete(); await app.close(); db.close(); });
  const requests: { ids: string[]; bytes: number }[] = [];
  const urls: string[] = [];
  const fetcher: Fetcher = async (url, init) => {
    init?.signal?.throwIfAborted();
    urls.push(url);
    const body = init?.body === undefined ? undefined : String(init.body);
    if (url === '/api/sync') {
      const json = JSON.parse(body!) as { changes: { id: string }[] };
      requests.push({ ids: json.changes.map((c) => c.id), bytes: new TextEncoder().encode(body!).byteLength });
    }
    const response = await app.inject({ method: (init?.method ?? 'GET') as 'GET' | 'POST' | 'PUT', url, payload: body,
      headers: { 'content-type': 'application/json', cookie: 'wuerfelchronist_session=test-session', 'x-wuerfelchronist-account': 'alice' } });
    return new Response(response.body, { status: response.statusCode, headers: { 'content-type': 'application/json' } });
  };
  const remote = async (docs: LocalDoc[]) => {
    const res = await fetcher('/api/sync', { method: 'POST', body: JSON.stringify({ deviceId: 'other', cursor: 0, changes: docs.map(({ version, dirty: _dirty, ...d }) => ({ ...d, baseVersion: version })) }) });
    expect(res.status).toBe(200);
    return res.json();
  };
  return { db, store, requests, urls, fetcher, remote };
}

describe('Begrenzte Dokument-Uploads', () => {
  it('überträgt mehr als 5000 Dokumente mit Eltern zuerst und löscht sie danach mit Kindern zuerst', async () => {
    const { store, fetcher, requests, db } = connection();
    const docs = [doc('z-root', null, 'kampagne'), doc('z-adventure', 'z-root', 'abenteuer'),
      ...Array.from({ length: 4999 }, (_, i) => doc(`a-scene-${String(i).padStart(4, '0')}`, 'z-adventure'))];
    await store.docs.bulkPut(docs);
    const uploaded = await syncDocuments(store, fetcher);
    expect(uploaded.accepted).toBe(5001);
    expect(uploaded.conflicts).toBe(0);
    expect(requests.map((r) => r.ids.length)).toEqual([5000, 1]);
    expect(requests[0]!.ids.slice(0, 2)).toEqual(['z-root', 'z-adventure']);
    expect(await store.pendingCount()).toBe(0);
    expect(db.prepare('SELECT COUNT(*) n FROM documents WHERE deleted = 0').get()).toEqual({ n: 5001 });

    requests.length = 0;
    await store.docs.bulkPut((await store.docs.toArray()).map((d) => ({ ...d, deleted: true, dirty: 1, changedAt: '2026-12-11T00:00:00Z' })));
    expect((await syncDocuments(store, fetcher)).accepted).toBe(5001);
    expect(requests.map((r) => r.ids.length)).toEqual([5000, 1]);
    expect(requests.at(-1)!.ids).toEqual(['z-root']);
    expect(await store.pendingCount()).toBe(0);
    expect(await store.conflicts.count()).toBe(0);
    expect(db.prepare('SELECT COUNT(*) n FROM documents WHERE deleted = 0').get()).toEqual({ n: 0 });
  }, 60000);

  it('misst UTF-8-Bytes und teilt große Unicode-Inhalte vor dem echten HTTP-Bodylimit', async () => {
    const { store, fetcher, requests } = connection();
    const text = '😀'.repeat(2_650_000);
    await store.docs.bulkPut(['one', 'two'].map((id) => ({ ...doc(id), data: { text } })));
    expect((await syncDocuments(store, fetcher)).accepted).toBe(2);
    expect(requests).toHaveLength(2);
    expect(requests.every((r) => r.bytes <= SYNC_MAX_BYTES && r.ids.length <= SYNC_MAX_CHANGES)).toBe(true);
    expect((await store.docs.get('two'))?.data.text).toBe(text);
    expect(await store.pendingCount()).toBe(0);
  }, 60000);

  it('hält zu große oder konfliktbehaftete Einträge lokal, ohne andere Änderungen auszuhungern', async () => {
    const { store, fetcher, requests, remote } = connection();
    await remote([{ ...doc('b-conflict'), data: { titel: 'server' } }]);
    const text = '😀'.repeat(SYNC_MAX_BYTES / 4 + 100);
    await store.docs.bulkPut([{ ...doc('a-large'), data: { text } }, doc('b-conflict'), doc('z-small')]);
    requests.length = 0;
    expect((await syncDocuments(store, fetcher)).accepted).toBe(1);
    expect((await store.conflicts.get('a-large'))?.reason).toBe('groesse');
    expect((await store.docs.get('a-large'))?.data.text).toBe(text);
    expect((await store.conflicts.get('b-conflict'))?.reason).toBe('version');
    expect(await store.pendingCount()).toBe(2);

    await store.saveDoc(doc('z-later'));
    requests.length = 0;
    expect((await syncDocuments(store, fetcher)).accepted).toBe(1);
    expect(requests.flatMap((r) => r.ids)).toEqual(['z-later']);
    expect(await store.pendingCount()).toBe(2);

    await store.updateDoc('a-large', () => ({ text: 'reduced without losing other entries' }));
    await resolveConflict(store, 'b-conflict', 'lokal');
    expect((await syncDocuments(store, fetcher)).accepted).toBe(2);
    expect(await store.pendingCount()).toBe(0);
    expect(await store.conflicts.count()).toBe(0);
  }, 60000);

  it('erhält während eines Uploads neuere Eingaben und lädt die späteren Batches frisch', async () => {
    const { store, fetcher } = connection();
    await store.docs.bulkPut(Array.from({ length: 5001 }, (_, i) => doc(String(i).padStart(5, '0'))));
    let first = true;
    await syncDocuments(store, async (...args) => {
      const response = await fetcher(...args);
      if (first) {
        first = false;
        await store.updateDoc('00000', () => ({ titel: 'typed during first upload' }));
        await store.updateDoc('05000', () => ({ titel: 'typed before second batch' }));
      }
      return response;
    });
    expect((await store.docs.get('00000'))?.data.titel).toBe('typed during first upload');
    expect((await store.docs.get('00000'))?.dirty).toBe(1);
    expect((await store.docs.get('05000'))?.data.titel).toBe('typed before second batch');
    expect((await store.docs.get('05000'))?.dirty).toBe(0);
    expect(await store.pendingCount()).toBe(1);
    await syncDocuments(store, fetcher);
    expect(await store.pendingCount()).toBe(0);
  }, 60000);
});

describe('Teilweise abgewiesene Bibliotheks-Uploads', () => {
  const entry = (id: string, kind: LibraryEntry['kind'] = 'regel'): LibraryEntry => ({ id, system: 'dnd2024', kind, name: id,
    origin: 'manuell', data: {}, tags: [], rulings: [], updatedAt: '2026-12-10T00:00:00Z' });

  it('bewahrt einen ungültigen alten Eintrag, überträgt den nächsten gültigen und führt den Pull aus', async () => {
    const { store, fetcher, urls, db } = connection();
    const bad = entry('dnd2024:a-invalid', 'kreatur');
    // Ein Altstand vor der neuen Datenvalidierung; normale saveLibrary-Aufrufe weisen ihn bereits ab.
    await store.library.put({ id: bad.id, system: bad.system, kind: bad.kind, name: bad.name, entry: bad, dirty: 1, changedAt: 'old-entry' });
    const valid = entry('dnd2024:z-valid');
    await store.saveLibrary(valid);
    await expect(syncLibrary(store, fetcher)).rejects.toMatchObject({ name: 'LibraryUploadError', failures: [{ id: bad.id, name: bad.name, status: 400 }] });
    expect((await store.library.get(bad.id))?.entry).toEqual(bad);
    expect((await store.library.get(bad.id))?.dirty).toBe(1);
    expect((await store.library.get(valid.id))?.dirty).toBe(0);
    expect(db.prepare('SELECT id FROM library WHERE id = ?').get(valid.id)).toEqual({ id: valid.id });
    expect(urls.filter((url) => url.startsWith('/api/library-changes'))).toHaveLength(2);
  });

  it.each([400, 403, 413])('bearbeitet nach dauerhaftem HTTP %s die weiteren Einträge und meldet das konkrete Problem', async (status) => {
    const { store, fetcher, db } = connection();
    const first = entry('dnd2024:a-first'), next = entry('dnd2024:z-next');
    await store.saveLibrary(first); await store.saveLibrary(next);
    const limited: Fetcher = (url, init) => init?.method === 'PUT' && url.endsWith(encodeURIComponent(first.id))
      ? Promise.resolve(new Response('{}', { status })) : fetcher(url, init);
    try { await syncLibrary(store, limited); throw new Error('expected failure'); }
    catch (error) {
      expect(error).toBeInstanceOf(LibraryUploadError);
      expect((error as Error).message).toContain(first.id);
      expect((error as Error).message).toContain(`HTTP ${status}`);
    }
    expect((await store.library.get(first.id))?.dirty).toBe(1);
    expect((await store.library.get(next.id))?.dirty).toBe(0);
    expect(db.prepare('SELECT id FROM library WHERE id = ?').get(next.id)).toBeDefined();
  });

  it.each([401, 409])('bricht bei HTTP %s für abgelaufene oder gewechselte Konten sofort ab', async (status) => {
    const { store, fetcher, db } = connection();
    const first = entry('dnd2024:a-first'), next = entry('dnd2024:z-next');
    await store.saveLibrary(first); await store.saveLibrary(next);
    const changedAccount: Fetcher = (url, init) => init?.method === 'PUT'
      ? Promise.resolve(new Response(JSON.stringify({ error: 'konto-gewechselt' }), { status })) : fetcher(url, init);
    await expect(syncLibrary(store, changedAccount)).rejects.toThrow(`HTTP ${status}`);
    expect(db.prepare('SELECT id FROM library WHERE id = ?').get(next.id)).toBeUndefined();
    expect((await store.library.get(next.id))?.dirty).toBe(1);
  });

  it('setzt bei Regeldaten-Schreibschutz fort, aber nicht bei Netzwerkfehlern', async () => {
    const { store, fetcher, db } = connection();
    const first = entry('dnd2024:a-first'), next = entry('dnd2024:z-next');
    await store.saveLibrary(first); await store.saveLibrary(next);
    const protectedEntry: Fetcher = (url, init) => init?.method === 'PUT' && url.endsWith(encodeURIComponent(first.id))
      ? Promise.resolve(new Response(JSON.stringify({ error: 'regeldaten-schreibgeschuetzt' }), { status: 409 })) : fetcher(url, init);
    await expect(syncLibrary(store, protectedEntry)).rejects.toBeInstanceOf(LibraryUploadError);
    expect((await store.library.get(next.id))?.dirty).toBe(0);
    const later = entry('dnd2024:zz-later'); await store.saveLibrary(later);
    const offline: Fetcher = (url, init) => init?.method === 'PUT' ? Promise.reject(new TypeError('network failed')) : fetcher(url, init);
    await expect(syncLibrary(store, offline)).rejects.toThrow('network failed');
    expect(db.prepare('SELECT id FROM library WHERE id = ?').get(later.id)).toBeUndefined();
  });
});

describe('Verwaiste Änderungen wieder zuordnen', () => {
  it('behält nach Elternlöschung alle Eingaben und synchronisiert sie nach einer bewussten Zielwahl', async () => {
    const { store, fetcher, remote, requests, db } = connection();
    await remote([doc('campaign', null, 'kampagne'), doc('old', 'campaign', 'abenteuer'), doc('new', 'campaign', 'abenteuer')]);
    await syncDocuments(store, fetcher);
    await remote([{ ...doc('old', 'campaign', 'abenteuer'), version: 1, deleted: true }]);
    await store.saveDoc({ ...doc('scene-offline', 'old'), data: { titel: 'Important notes', text: 'All original details' } });
    await syncDocuments(store, fetcher);
    expect((await store.conflicts.get('scene-offline'))?.parent).toEqual({ id: 'old', reason: 'geloescht' });
    expect((await store.docs.get('scene-offline'))?.dirty).toBe(1);
    requests.length = 0;
    await syncDocuments(store, fetcher);
    expect(requests.flatMap((r) => r.ids)).toEqual([]);
    await expect(resolveConflict(store, 'scene-offline', 'lokal')).rejects.toThrow('ziel-erforderlich');
    await expect(resolveParentConflict(store, 'scene-offline', 'old')).rejects.toThrow('ungueltiges-ziel');
    await store.updateDoc('scene-offline', (d) => ({ ...d, extra: 'Edited while resolving' }));
    await resolveParentConflict(store, 'scene-offline', 'new');
    expect((await syncDocuments(store, fetcher)).accepted).toBe(1);
    expect(await store.conflicts.count()).toBe(0);
    const saved = db.prepare('SELECT parent_id, data FROM documents WHERE id = ?').get('scene-offline') as { parent_id: string; data: string };
    expect(saved.parent_id).toBe('new');
    expect(JSON.parse(saved.data)).toEqual({ titel: 'Important notes', text: 'All original details', extra: 'Edited while resolving' });
  });

  it('weist ein Ziel mit falschem System oder Typ und indirekte Kreise ab', async () => {
    const { store } = connection();
    const local = doc('adventure', 'missing', 'abenteuer');
    await store.docs.bulkPut([local, doc('scene', null, 'szene'), { ...doc('other-system', null, 'kampagne'), system: 'dnd2024' }, doc('cycle', 'adventure', 'kampagne')]);
    await store.conflicts.put({ id: local.id, local, server: null, reason: 'parent', parent: { id: 'missing', reason: 'fehlt' } });
    for (const id of ['scene', 'other-system', 'cycle']) await expect(resolveParentConflict(store, local.id, id)).rejects.toThrow('ungueltiges-ziel');
    expect((await store.docs.get(local.id))?.parentId).toBe('missing');
    expect(await store.conflicts.count()).toBe(1);
  });
});
