import { existsSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { buildApp, CSP } from '../src/app';
import { aufraeumen, msBis, sicherungAnlegen, sicherungEinspielen, sicherungenAuflisten } from '../src/backup';
import { datenstand, openDatabase } from '../src/db/database';
import { sync } from '../src/sync';

const tmp = () => mkdtempSync(join(tmpdir(), 'wuerfelchronist-betrieb-'));

describe('Datensicherung', () => {
  it('legt eine lesbare, komprimierte Sicherung an und spielt sie zurück', async () => {
    const dir = tmp();
    const dbDatei = join(dir, 'wuerfelchronist.db');
    const db = openDatabase(dbDatei);
    expect(db.pragma('user_version', { simple: true })).toBe(3);
    db.prepare("INSERT INTO users (id, username, display_name, password_hash, created_at) VALUES ('u1','anna','Anna','x','2026')").run();
    db.prepare("INSERT INTO appearance_preferences VALUES ('u1', 'duester', 1, 4)").run();
    const s = await sicherungAnlegen(db, join(dir, 'sicherungen'), { now: new Date(2026, 11, 9, 3) });
    expect(s.datei).toBe('wuerfelchronist-2026-12-09.db.gz');
    expect(s.groesse).toBeGreaterThan(0);

    // Danach geänderte Daten verschwinden beim Zurückspielen wieder.
    db.prepare("INSERT INTO users (id, username, display_name, password_hash, created_at) VALUES ('u2','bert','Bert','x','2026')").run();
    db.close();
    const alt = await sicherungEinspielen(join(dir, 'sicherungen', s.datei), dbDatei);
    expect(existsSync(alt)).toBe(true);
    const neu = new Database(dbDatei, { readonly: true });
    expect(neu.prepare('SELECT username FROM users').all()).toEqual([{ username: 'anna' }]);
    expect(neu.prepare('SELECT * FROM appearance_preferences').all()).toEqual([{ user_id: 'u1', theme_id: 'duester', allow_adventure_theme: 1, revision: 4 }]);
    neu.close();
  });

  it('lässt die bisherige Datenbank bei einer fremden oder beschädigten Sicherung unverändert', async () => {
    const dir = tmp();
    const datei = join(dir, 'wuerfelchronist.db');
    const db = openDatabase(datei);
    const stand = datenstand(db);
    db.close();
    const fremd = join(dir, 'fremd.db');
    const andere = new Database(fremd);
    andere.exec('CREATE TABLE fremd (id INTEGER); PRAGMA user_version=1');
    andere.close();
    const archiv = join(dir, 'fremd.db.gz');
    writeFileSync(archiv, gzipSync(readFileSync(fremd)));
    await expect(sicherungEinspielen(archiv, datei)).rejects.toThrow();
    writeFileSync(archiv, 'ungültiges gzip');
    await expect(sicherungEinspielen(archiv, datei)).rejects.toThrow();
    const unveraendert = openDatabase(datei);
    expect(datenstand(unveraendert)).toBe(stand);
    unveraendert.close();
  });

  it('von Hand angelegte Sicherungen tragen die Uhrzeit, planmäßige ersetzen die vom selben Tag', async () => {
    const dir = tmp();
    const db = openDatabase(':memory:');
    await sicherungAnlegen(db, dir, { now: new Date(2026, 11, 9, 3) });
    await sicherungAnlegen(db, dir, { now: new Date(2026, 11, 9, 4) });
    await sicherungAnlegen(db, dir, { now: new Date(2026, 11, 9, 14, 30, 5), vonHand: true });
    expect(sicherungenAuflisten(dir).map((s) => s.datei).sort()).toEqual(['wuerfelchronist-2026-12-09-143005.db.gz', 'wuerfelchronist-2026-12-09.db.gz']);
  });

  it('behält die Sicherungen der letzten 14 Tage', () => {
    const dir = tmp();
    for (let d = 1; d <= 20; d++) {
      const f = join(dir, `wuerfelchronist-2026-11-${String(d).padStart(2, '0')}.db.gz`);
      writeFileSync(f, 'x');
      utimesSync(f, new Date(), new Date());
    }
    writeFileSync(join(dir, 'fremd.txt'), 'bleibt');
    const weg = aufraeumen(dir);
    expect(weg).toHaveLength(6);
    expect(sicherungenAuflisten(dir)).toHaveLength(14);
    expect(sicherungenAuflisten(dir).at(-1)!.datum).toBe('2026-11-07');
    expect(existsSync(join(dir, 'fremd.txt'))).toBe(true);
  });

  it('Zurückspielen vergibt einen neuen Datenstand; Browser mit altem Stand gleichen neu ab', async () => {
    const dir = tmp();
    const dbDatei = join(dir, 'wuerfelchronist.db');
    const db = openDatabase(dbDatei);
    db.prepare("INSERT INTO users (id, username, display_name, password_hash, created_at) VALUES ('u1','anna','Anna','x','2026')").run();
    const alt = datenstand(db);
    const r1 = sync(db, 'u1', { deviceId: 'd', cursor: 0, changes: [{ id: 's1', type: 'szene', baseVersion: 0, data: {}, deleted: false, changedAt: '2026' }] });
    expect(r1.stand).toBe(alt);
    expect(sync(db, 'u1', { deviceId: 'd', cursor: 99, changes: [] }).neuAufgesetzt).toBe(true);
    const s = await sicherungAnlegen(db, join(dir, 'sicherungen'));
    db.close();
    await sicherungEinspielen(join(dir, 'sicherungen', s.datei), dbDatei);
    const neu = openDatabase(dbDatei);
    expect(datenstand(neu)).not.toBe(alt);
    const r2 = sync(neu, 'u1', { deviceId: 'd', cursor: r1.cursor, stand: alt, changes: [{ id: 's2', type: 'szene', baseVersion: 0, data: {}, deleted: false, changedAt: '2026' }] });
    expect(r2.neuAufgesetzt).toBe(true);
    expect(r2.accepted).toEqual([]);
    neu.close();
  });

  it('plant die nächste Sicherung zur angegebenen Stunde', () => {
    expect(msBis(3, new Date(2026, 11, 9, 2, 0, 0))).toBe(3_600_000);
    expect(msBis(3, new Date(2026, 11, 9, 3, 0, 0))).toBe(24 * 3_600_000);
  });
});

describe('Konten und Sicherheit', () => {
  const dir = tmp();
  const db = openDatabase(':memory:');
  const app = buildApp({ db, sicherungDir: join(dir, 'sicherungen') });
  async function req(method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown, cookie = '') {
    const r = await app.inject({ method, url, payload: payload as never, headers: cookie ? { cookie } : {} });
    let body: any = null;
    try {
      body = r.json();
    } catch {
      body = r.body;
    }
    return { status: r.statusCode, body, headers: r.headers };
  }
  const anmelden = async (username: string, password: string) => {
    const r = await req('POST', '/api/auth/login', { username, password });
    return r.status === 200 ? String(r.headers['set-cookie']).split(';')[0]! : '';
  };

  it('unterbindet die Web-Ersteinrichtung im nativen Betrieb', async () => {
    const isolated = openDatabase(':memory:');
    const native = buildApp({ db: isolated, allowWebSetup: false });
    try {
      const response = await native.inject({ method: 'POST', url: '/api/setup', payload: {
        username: 'admin', displayName: 'Admin', password: 'admin-passwort',
      } });
      expect(response.statusCode).toBe(403);
    } finally { await native.close(); isolated.close(); }
  });

  it('sendet Sicherheitsheader', async () => {
    const r = await req('GET', '/api/health');
    expect(r.headers['content-security-policy']).toBe(CSP);
    expect(r.headers['x-frame-options']).toBe('DENY');
    expect(r.headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(r.headers['cross-origin-embedder-policy']).toBe('require-corp');
  });

  it('Admin legt Konten an, setzt Passwörter zurück und sieht Sicherungen', async () => {
    await req('POST', '/api/setup', { username: 'admin', displayName: 'Admin', password: 'admin-passwort' });
    const admin = await anmelden('admin', 'admin-passwort');
    const neu = await req('POST', '/api/users', { username: 'bea', displayName: 'Bea', password: 'bea-passwort1' }, admin);
    expect(neu.body.user.isAdmin).toBe(false);
    expect((await req('POST', '/api/users', { username: 'BEA', displayName: 'x', password: 'bea-passwort1' }, admin)).status).toBe(409);
    expect((await req('GET', '/api/users', undefined, admin)).body.users.map((u: { username: string }) => u.username)).toEqual(['admin', 'bea']);

    const bea = await anmelden('bea', 'bea-passwort1');
    expect((await req('GET', '/api/users', undefined, bea)).status).toBe(403);
    expect((await req('GET', '/api/admin/sicherungen', undefined, bea)).status).toBe(403);

    // Zurücksetzen meldet Bea ab.
    expect((await req('PUT', `/api/users/${neu.body.user.id}/passwort`, { passwort: 'neues-passwort' }, admin)).status).toBe(200);
    expect((await req('GET', '/api/auth/me', undefined, bea)).status).toBe(401);
    expect(await anmelden('bea', 'bea-passwort1')).toBe('');
    expect(await anmelden('bea', 'neues-passwort')).not.toBe('');

    const s = await req('POST', '/api/admin/sicherungen', undefined, admin);
    expect(s.body.sicherung.datei).toMatch(/^wuerfelchronist-\d{4}-\d{2}-\d{2}-\d{6}\.db\.gz$/);
    expect((await req('GET', '/api/admin/sicherungen', undefined, admin)).body.sicherungen).toHaveLength(1);
    const dl = await app.inject({ method: 'GET', url: `/api/admin/sicherungen/${s.body.sicherung.datei}`, headers: { cookie: admin } });
    expect(dl.statusCode).toBe(200);
    expect(dl.headers['content-type']).toBe('application/gzip');
    expect((await req('GET', '/api/admin/sicherungen/..%2Fwuerfelchronist.db', undefined, admin)).status).toBe(404);
  });

  it('eigenes Passwort ändern verlangt das alte Passwort und hält die eigene Sitzung', async () => {
    const c = await anmelden('admin', 'admin-passwort');
    expect((await req('POST', '/api/auth/passwort', { alt: 'falsch', neu: 'anderes-passwort' }, c)).status).toBe(403);
    expect((await req('POST', '/api/auth/passwort', { alt: 'admin-passwort', neu: 'anderes-passwort' }, c)).status).toBe(200);
    expect((await req('GET', '/api/auth/me', undefined, c)).status).toBe(200);
  });
});
