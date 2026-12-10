import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GLOBAL_JE_SEITE, type GlobalMuster } from '@wuerfelchronist/shared';
import { buildApp } from '../src/app';
import { migrate, openDatabase, type DB } from '../src/db/database';
import { musterEinreichen, musterEntscheiden, musterVerwaltung } from '../src/wuerfelmuster';

const beispiel = (wert = 2, block = 1): GlobalMuster => ({ format: 1, art: 'w6', wert,
  merkmal: Array.from({ length: 256 }, (_, i) => Math.floor(i / block) % 2 ? 16 : -16) });
let db: DB, app: ReturnType<typeof buildApp>;
const url = '/api/wuerfelmuster';
function req(method: 'GET' | 'POST' | 'PUT', path: string, user?: string, payload?: unknown, expected?: string) {
  return app.inject({ method, url: path, payload: payload as never, headers: {
    ...(user ? { cookie: `wuerfelchronist_session=s-${user}` } : {}), ...(expected ? { 'x-wuerfelchronist-account': expected } : {}),
  } });
}

beforeEach(() => {
  db = openDatabase(':memory:');
  for (const [id, admin] of [['admin', 1], ['a', 0], ['b', 0]] as const) {
    db.prepare('INSERT INTO users (id, username, display_name, password_hash, is_admin, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, id, id, 'unused', admin, '2026-01-01');
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)').run(`s-${id}`, id, '2026-01-01', '2099-01-01');
  }
  app = buildApp({ db });
});
afterEach(async () => { await app.close(); db.close(); });

describe('Globale Muster: Authentifizierung, Freigabe und Datenschutz', () => {
  it('migriert eine bestehende V1-Datenbank ohne Konten oder Dokumente zu löschen', () => {
    db.prepare("INSERT INTO documents (id, owner_id, type, version, data, updated_at, seq) VALUES ('doc','a','abenteuer',1,'{}','2026',1)").run();
    // Reconstruct the prior schema; the first migration must remain unchanged.
    db.exec('DROP TABLE appearance_preferences; DROP TABLE wuerfelmuster; DROP TABLE wuerfelmuster_limit; PRAGMA user_version=1');
    migrate(db); migrate(db);
    expect(db.pragma('user_version', { simple: true })).toBe(3);
    expect(db.prepare('SELECT owner_id FROM documents WHERE id = ?').get('doc')).toEqual({ owner_id: 'a' });
    expect(db.prepare('SELECT count(*) n FROM users').get()).toEqual({ n: 3 });
    expect(musterEinreichen(db, 'a', beispiel())).toBe('eingereicht');
  });
  it('erzwingt Anmeldung und Adminrecht, akzeptiert keine Privatfelder und schützt Kontowechsel', async () => {
    expect((await req('GET', url)).statusCode).toBe(401);
    expect((await req('POST', url, undefined, beispiel())).statusCode).toBe(401);
    expect((await req('GET', `${url}/verwaltung`, 'a')).statusCode).toBe(403);
    expect((await req('PUT', `${url}/verwaltung/${'a'.repeat(64)}`, 'a', { aktion: 'freigeben' })).statusCode).toBe(403);
    expect((await req('POST', url, 'a', { ...beispiel(), spieler: 'Privat' })).statusCode).toBe(400);
    expect((await req('POST', url, 'a', { ...beispiel(), bild: 'raw' })).statusCode).toBe(400);
    expect((await req('POST', url, 'a', beispiel(), 'b')).statusCode).toBe(409);
    expect((await req('POST', url, 'a', { ...beispiel(), merkmal: Array(5000).fill(0) })).statusCode).toBe(413);
    expect((await req('GET', url, 'b')).json().muster).toEqual([]);
  });
  it('veröffentlicht erst nach Freigabe, dedupliziert, meldet Revisionen und entfernt widerrufene Muster', async () => {
    const initial = (await req('GET', url, 'a')).json();
    expect((await req('POST', url, 'a', beispiel())).json()).toEqual({ status: 'eingereicht' });
    expect((await req('POST', url, 'b', beispiel())).json()).toEqual({ status: 'wartend' });
    expect((await req('POST', url, 'b', beispiel(3))).statusCode).toBe(409);
    expect((await req('GET', url, 'b')).json()).toEqual(initial);
    const queue = (await req('GET', `${url}/verwaltung`, 'admin')).json();
    expect(queue.total).toBe(1);
    const id = queue.eintraege[0].id;
    expect(queue.eintraege[0]).toEqual({ id, muster: beispiel() });
    expect((await req('PUT', `${url}/verwaltung/${id}`, 'admin', { aktion: 'freigeben' })).statusCode).toBe(200);
    const active = (await req('GET', url, 'b')).json();
    expect(active.muster).toEqual([beispiel()]);
    expect(active.revision).not.toBe(initial.revision);
    expect((await req('GET', `${url}?revision=${active.revision}`, 'a')).json()).toEqual({ format: 1, revision: active.revision, unveraendert: true });
    expect((await req('POST', url, 'b', beispiel())).json()).toEqual({ status: 'freigegeben' });
    expect((await req('PUT', `${url}/verwaltung/${id}`, 'admin', { aktion: 'entfernen' })).statusCode).toBe(200);
    expect((await req('GET', `${url}?revision=${active.revision}`, 'b')).json()).toEqual(initial);
    const columns = db.prepare('PRAGMA table_info(wuerfelmuster)').all() as { name: string }[];
    expect(columns.map((c) => c.name)).toEqual(['id', 'format', 'art', 'wert', 'merkmal', 'freigegeben']);
  });
  it('begrenzt die Zahl freigegebener Muster je Art und Wert', () => {
    for (let i = 0; i <= GLOBAL_JE_SEITE; i++) expect(musterEinreichen(db, 'a', beispiel(2, 2 ** i))).toBe('eingereicht');
    const entries = musterVerwaltung(db, false, 0).eintraege;
    for (const e of entries.slice(0, GLOBAL_JE_SEITE)) expect(musterEntscheiden(db, e.id, 'freigeben')).toBe('ok');
    expect(musterEntscheiden(db, entries.at(-1)!.id, 'freigeben')).toBe('seite-voll');
    expect(musterVerwaltung(db, true, 0).total).toBe(GLOBAL_JE_SEITE);
    expect(musterEntscheiden(db, entries[0]!.id, 'entfernen')).toBe('ok');
    expect(musterEntscheiden(db, entries.at(-1)!.id, 'freigeben')).toBe('ok');
  });
  it('limitiert neue Beiträge eines Kontos, setzt das Limit am Folgetag zurück', () => {
    const sample = (i: number): GlobalMuster => ({ ...beispiel(), merkmal: beispiel().merkmal.map((n, j) => j === i * 2 || j === i * 2 + 1 ? -n : n) });
    for (let i = 0; i < 48; i++) expect(musterEinreichen(db, 'a', sample(i), '2026-12-10')).toBe('eingereicht');
    expect(musterEinreichen(db, 'a', sample(48), '2026-12-10')).toBe('tageslimit');
    expect(musterEinreichen(db, 'b', sample(48), '2026-12-10')).toBe('eingereicht');
    expect(musterEinreichen(db, 'a', sample(49), '2026-12-11')).toBe('eingereicht');
  });
});
