import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Austausch, LibraryEntry } from '@slz/shared';
import { activateAccountStore, legacyRecoveryData, LocalStore } from '../src/lib/store';
import { resolveConflict, syncDocuments, syncLibrary, type Fetcher } from '../src/lib/sync';
import { backupEinspielen } from '../src/lib/austausch';

let counter = 0;
const opened: LocalStore[] = [];
const fresh = () => { const s = new LocalStore(`regression-${counter++}`); opened.push(s); return s; };
afterEach(async () => { vi.unstubAllGlobals(); vi.restoreAllMocks(); for (const s of opened.splice(0)) await s.delete(); });
const doc = (id: string, titel: string) => ({ id, type: 'szene', system: 'dsa5', parentId: null, data: { titel }, deleted: false });
const entry = (id: string, name: string): LibraryEntry => ({ id, name, system: 'dsa5', kind: 'kreatur', origin: 'manuell', data: {}, tags: [], rulings: [], updatedAt: '2026-12-09' });
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

function server() {
  let seq = 0;
  let stand = 'initial';
  const docs = new Map<string, any>();
  const library = new Map<string, { entry: LibraryEntry; seq: number }>();
  const putLibrary = (e: LibraryEntry) => library.set(e.id, { entry: e, seq: ++seq });
  const fetcher: Fetcher = async (url, init) => {
    if (url.startsWith('/api/library-changes')) {
      const since = Number(new URL(url, 'http://localhost').searchParams.get('since'));
      const rows = [...library.values()].filter((r) => r.seq > since).sort((a, b) => a.seq - b.seq);
      return json({ entries: rows.map((r) => r.entry), cursor: rows.at(-1)?.seq ?? since, more: false, stand });
    }
    if (url.startsWith('/api/library/') && init?.method === 'PUT') {
      const e = JSON.parse(String(init.body)) as LibraryEntry;
      putLibrary(e);
      return json({ entry: e });
    }
    const req = JSON.parse(String(init?.body));
    if (req.stand && req.stand !== stand) return json({ accepted: [], conflicts: [], pull: [], cursor: req.cursor, stand, neuAufgesetzt: true });
    const accepted: any[] = [], conflicts: any[] = [];
    for (const c of req.changes) {
      const old = docs.get(c.id);
      if ((old?.version ?? 0) !== c.baseVersion) { conflicts.push({ id: c.id, server: old ?? null, reason: 'version' }); continue; }
      const d = { ...c, version: (old?.version ?? 0) + 1, updatedAt: c.changedAt, seq: ++seq };
      docs.set(c.id, d);
      accepted.push({ id: c.id, version: d.version });
    }
    const pull = [...docs.values()].filter((d) => d.seq > req.cursor).sort((a, b) => a.seq - b.seq);
    return json({ accepted, conflicts, pull, cursor: pull.at(-1)?.seq ?? req.cursor, stand });
  };
  return { docs, library, fetcher, putLibrary, reset: () => { seq = 0; stand += '-restored'; docs.clear(); library.clear(); } };
}

describe('Kontogetrennter Gerätespeicher', () => {
  it('erhält Offline-Entwürfe im ursprünglichen Konto und verwendet getrennte Cursor', async () => {
    const aId = `a-${crypto.randomUUID()}`, bId = `b-${crypto.randomUUID()}`;
    const f = (async () => json({ pull: [] })) as typeof fetch;
    const a = await activateAccountStore(aId, f); opened.push(a);
    await a.saveDoc(doc('a-secret', 'Nur A'));
    await a.setMeta('docCursor', 99);
    const b = await activateAccountStore(bId, f); opened.push(b);
    expect(await b.docs.count()).toBe(0);
    expect(await b.getMeta('docCursor', 0)).toBe(0);
    expect(a.syncSignal.aborted).toBe(true);
    expect(await a.pendingCount()).toBe(1);
    const again = await activateAccountStore(aId, f);
    expect((await again.docs.get('a-secret'))?.data.titel).toBe('Nur A');
    expect(again.syncSignal.aborted).toBe(false);
  });

  it('migriert aus einem gemischten Legacy-Store nur serverseitig verifizierte Eigentümer-IDs', async () => {
    const legacy = new LocalStore('sl-zentrale'); opened.push(legacy);
    await legacy.saveDoc(doc('old-a', 'A'));
    await legacy.saveDoc(doc('old-b', 'B'));
    await legacy.saveDoc(doc('unknown-draft', 'Unzugeordnet'));
    await legacy.setMeta('user', JSON.stringify({ id: 'wrong-remembered-user' }));
    await legacy.setMeta('docCursor', 999);
    const id = `owner-${crypto.randomUUID()}`;
    const f = vi.fn(async (_url, init) => {
      expect(new Headers(init?.headers).get('x-slz-account')).toBe(id);
      expect(JSON.parse(String(init?.body)).changes).toEqual([]);
      return json({ pull: [{ id: 'old-a' }] });
    });
    const target = await activateAccountStore(id, f as typeof fetch); opened.push(target);
    expect((await target.docs.toArray()).map((d) => d.id)).toEqual(['old-a']);
    expect(await target.getMeta('docCursor', 0)).toBe(0);
    expect(await legacy.docs.count()).toBe(3);
    expect(await legacy.docs.get('unknown-draft')).toBeDefined();
    const recovery = await legacyRecoveryData();
    expect(recovery.docs.map((d) => d.id).sort()).toEqual(['old-b', 'unknown-draft']);
  });
});

describe('Konflikte und überlappende Antworten', () => {
  it('erhält zwei lokale Änderungen innerhalb derselben Millisekunde während eines Abgleichs', async () => {
    const s = fresh(), remote = server();
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-09T12:00:00Z'));
    const first = await s.saveDoc(doc('scene', 'Zuerst'));
    await syncDocuments(s, async (...args) => {
      await s.saveDoc(doc('scene', 'Danach'));
      return remote.fetcher(...args);
    });
    const after = await s.docs.get('scene');
    expect(after?.changedAt).not.toBe(first.changedAt);
    expect(after?.data.titel).toBe('Danach');
    expect(after?.dirty).toBe(1);
    await syncDocuments(s, remote.fetcher);
    expect(remote.docs.get('scene').data.titel).toBe('Danach');
  });
  it.each(['lokal', 'kopie'] as const)('nimmt bei %s auch Eingaben nach dem Erkennen des Konflikts mit', async (choice) => {
    const remote = server(), a = fresh(), b = fresh();
    await a.saveDoc(doc('scene', 'Basis')); await syncDocuments(a, remote.fetcher); await syncDocuments(b, remote.fetcher);
    await a.saveDoc(doc('scene', 'Lokal zuerst')); await b.saveDoc(doc('scene', 'Server'));
    await syncDocuments(b, remote.fetcher); await syncDocuments(a, remote.fetcher);
    await a.saveDoc(doc('scene', 'Lokal zuletzt'));
    const copied = await resolveConflict(a, 'scene', choice);
    expect((await a.docs.get(copied ?? 'scene'))?.data.titel).toBe(choice === 'kopie' ? 'Lokal zuletzt (Kopie)' : 'Lokal zuletzt');
  });

  it('serialisiert mehrere Sync-Auslöser desselben Stores', async () => {
    const s = fresh(), remote = server();
    await s.saveDoc(doc('scene', 'Basis'));
    let captured!: () => void, release!: () => void;
    const started = new Promise<void>((r) => { captured = r; });
    const gate = new Promise<void>((r) => { release = r; });
    let calls = 0;
    const f: Fetcher = async (...args) => { calls++; const r = await remote.fetcher(...args); if (calls === 1) { captured(); await gate; } return r; };
    const first = syncDocuments(s, f); await started;
    const second = syncDocuments(s, f);
    await new Promise((r) => setTimeout(r, 5));
    expect(calls).toBe(1);
    release(); await Promise.all([first, second]);
    expect(await s.pendingCount()).toBe(0);
    expect(await s.conflicts.count()).toBe(0);
  });

  it('eine alte Antwort aus einem zweiten Tab setzt Version und Cursor nicht zurück', async () => {
    const s = fresh(), otherTab = new LocalStore(s.name), remote = server();
    await s.saveDoc(doc('scene', 'Basis')); await syncDocuments(s, remote.fetcher);
    await s.setMeta('docCursor', 0);
    let captured!: () => void, release!: () => void;
    const started = new Promise<void>((r) => { captured = r; });
    const gate = new Promise<void>((r) => { release = r; });
    const old = syncDocuments(s, async (...args) => { const r = await remote.fetcher(...args); captured(); await gate; return r; });
    await started;
    await remote.fetcher('/api/sync', { body: JSON.stringify({ cursor: 0, changes: [{ ...doc('scene', 'Neu'), baseVersion: 1, changedAt: '2026-12-09' }] }) });
    await syncDocuments(otherTab, remote.fetcher);
    release(); await old;
    expect((await s.docs.get('scene'))?.data.titel).toBe('Neu');
    expect((await s.docs.get('scene'))?.version).toBe(2);
    expect(await s.getMeta('docCursor', 0)).toBe(2);
    otherTab.close();
  });

  it('verarbeitet keine Antwort mehr nach dem Abmelden des Kontos', async () => {
    const s = fresh(), remote = server();
    await s.saveDoc(doc('scene', 'Offline-Entwurf'));
    await expect(syncDocuments(s, async (...args) => { const r = await remote.fetcher(...args); s.pauseSync(); return r; })).rejects.toThrow();
    expect((await s.docs.get('scene'))?.dirty).toBe(1);
    expect((await s.docs.get('scene'))?.version).toBe(0);
  });
});

describe('Bibliothekswarteschlange und Wiederherstellung', () => {
  it('ein bereits gestarteter Import bleibt beim alten Konto, auch wenn der erste Lesezugriff verzögert ist', async () => {
    const remote = server();
    const a = await activateAccountStore(`slow-a-${crypto.randomUUID()}`, remote.fetcher as typeof fetch); opened.push(a);
    const collection = a.docs.filter((d) => !d.deleted);
    const original = collection.primaryKeys.bind(collection);
    let captured!: () => void, release!: () => void;
    const started = new Promise<void>((r) => { captured = r; });
    const gate = new Promise<void>((r) => { release = r; });
    vi.spyOn(a.docs, 'filter').mockReturnValueOnce(collection);
    vi.spyOn(collection, 'primaryKeys').mockImplementation((async () => { const ids = await original(); captured(); await gate; return ids; }) as typeof collection.primaryKeys);
    const file: Austausch = { format: 'sl-zentrale', version: 1, art: 'backup', titel: 'Test', exportiertAm: '2026', docs: [{ id: 'private-a', type: 'szene', system: 'dsa5', parentId: null, data: { titel: 'A' } }], bibliothek: [] };
    const running = backupEinspielen(file, false);
    await started;
    const b = await activateAccountStore(`slow-b-${crypto.randomUUID()}`, remote.fetcher as typeof fetch); opened.push(b);
    release(); await running;
    expect(await a.docs.get('private-a')).toBeDefined();
    expect(await b.docs.get('private-a')).toBeUndefined();
  });

  it('lädt einen offline importierten Gegner beim nächsten Abgleich automatisch hoch', async () => {
    const remote = server();
    const s = await activateAccountStore(`import-${crypto.randomUUID()}`, remote.fetcher as typeof fetch); opened.push(s);
    const file: Austausch = { format: 'sl-zentrale', version: 1, art: 'backup', titel: 'Test', exportiertAm: '2026', docs: [], bibliothek: [entry('dsa5:custom', 'Eigener Gegner')] };
    vi.stubGlobal('fetch', async () => { throw new TypeError('offline'); });
    const imported = await backupEinspielen(file, false);
    expect(imported.bibliothekNurLokal).toBe(1);
    expect(await s.pendingCount()).toBe(1);
    await syncLibrary(s, remote.fetcher);
    expect(remote.library.get('dsa5:custom')?.entry.name).toBe('Eigener Gegner');
    expect(await s.pendingCount()).toBe(0);
  });

  it('die Option Überschreiben stellt auch bestehende eigene Werteblöcke wieder her', async () => {
    const remote = server();
    const s = await activateAccountStore(`overwrite-${crypto.randomUUID()}`, remote.fetcher as typeof fetch); opened.push(s);
    remote.putLibrary(entry('dsa5:custom', 'Aktuell')); await syncLibrary(s, remote.fetcher);
    vi.stubGlobal('fetch', remote.fetcher);
    const file: Austausch = { format: 'sl-zentrale', version: 1, art: 'backup', titel: 'Test', exportiertAm: '2026', docs: [], bibliothek: [entry('dsa5:custom', 'Sicherungsstand')] };
    await backupEinspielen(file, true);
    expect((await s.library.get('dsa5:custom'))?.entry.name).toBe('Sicherungsstand');
    expect(remote.library.get('dsa5:custom')?.entry.name).toBe('Sicherungsstand');
  });

  it('setzt nach Server-Restore den Library-Cursor zurück und erhält ausstehende Uploads', async () => {
    const remote = server(), s = fresh();
    remote.putLibrary(entry('dsa5:one', 'Alt'));
    remote.putLibrary(entry('dsa5:gone', 'Nach Sicherung'));
    await syncLibrary(s, remote.fetcher);
    await s.saveLibrary(entry('dsa5:pending', 'Offline erhalten'));
    remote.reset(); remote.putLibrary(entry('dsa5:new', 'Nach Restore neu'));
    await syncLibrary(s, remote.fetcher);
    expect(await s.library.get('dsa5:gone')).toBeUndefined();
    expect((await s.library.get('dsa5:new'))?.name).toBe('Nach Restore neu');
    expect(remote.library.get('dsa5:pending')?.entry.name).toBe('Offline erhalten');
    expect(await s.pendingCount()).toBe(0);
  });
});
