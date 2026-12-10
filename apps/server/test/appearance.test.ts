import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { migrate, openDatabase, type DB } from '../src/db/database';

let db: DB;
let app: ReturnType<typeof buildApp>;
const light = { themeId: 'aventurien', allowAdventureTheme: false, revision: 0 };
const dark = { themeId: 'duester', allowAdventureTheme: false, revision: 0 };
beforeEach(() => {
  db = openDatabase(':memory:');
  for (const id of ['one', 'two']) {
    db.prepare('INSERT INTO users (id, username, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(id, id, id, 'unused', '2026-12-10');
    db.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(`session-${id}`, id, '2026-12-10', '2099-12-10');
  }
  app = buildApp({ db });
});
afterEach(async () => { await app.close(); db.close(); });

const request = (accountId: string | null, method: 'GET' | 'PUT' = 'GET', payload?: unknown, expectedAccount?: string) => app.inject({
  method, url: '/api/preferences/appearance', payload: payload as never,
  headers: { ...(accountId ? { cookie: `wuerfelchronist_session=session-${accountId}` } : {}), ...(expectedAccount ? { 'x-wuerfelchronist-account': expectedAccount } : {}) },
});

describe('Kontogebundene Darstellung', () => {
  it('erfordert Anmeldung und aktiviert Abenteuerfarben niemals automatisch', async () => {
    expect((await request(null)).statusCode).toBe(401);
    expect((await request(null, 'PUT', dark)).statusCode).toBe(401);
    const result = await request('one');
    expect(result.json()).toEqual(light);
    expect(result.headers['cache-control']).toBe('no-store');
  });

  it('teilt die Einstellung zwischen Sitzungen desselben Kontos, aber nicht mit anderen Konten', async () => {
    const saved = await request('one', 'PUT', { ...dark, allowAdventureTheme: true });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toEqual({ ...dark, allowAdventureTheme: true, revision: 1 });
    expect((await request('one')).json()).toEqual(saved.json());
    expect((await request('two')).json()).toEqual(light);
    expect((await request('two', 'PUT', dark, 'one')).statusCode).toBe(409);
    expect((await request('two')).json()).toEqual(light);
  });

  it('weist ein veraltetes paralleles Schreiben ab, statt eine neuere Auswahl zu überschreiben', async () => {
    const responses = await Promise.all([
      request('one', 'PUT', dark),
      request('one', 'PUT', { ...light, allowAdventureTheme: true }),
    ]);
    expect(responses.map((response) => response.statusCode).sort()).toEqual([200, 409]);
    const winner = responses.find((response) => response.statusCode === 200)!.json();
    expect((await request('one')).json()).toEqual(winner);
    expect(responses.find((response) => response.statusCode === 409)!.json()).toEqual({ error: 'darstellung-geaendert' });
    const unchanged = await request('one', 'PUT', winner);
    expect(unchanged.json()).toEqual(winner);
  });

  it('validiert den vollständigen Vertrag und lässt keine fremde Konto-ID zu', async () => {
    for (const payload of [
      { ...dark, themeId: 'finsterwald' }, { ...dark, themeId: 'unknown' }, { ...dark, revision: -1 },
      { ...dark, allowAdventureTheme: 'true' }, { ...dark, userId: 'two' }, { themeId: 'duester' },
    ]) expect((await request('one', 'PUT', payload)).statusCode).toBe(400);
    expect((await request('one')).json()).toEqual(light);
  });

  it('migriert Schema 2 ohne Abenteuer oder Konten zu ändern', () => {
    const legacy = new Database(':memory:');
    legacy.exec('CREATE TABLE users (id TEXT PRIMARY KEY); CREATE TABLE documents (id TEXT PRIMARY KEY, data TEXT); INSERT INTO users VALUES (\'old\'); INSERT INTO documents VALUES (\'adventure\',\'{"themeId":"finsterwald"}\'); PRAGMA user_version=2');
    migrate(legacy);
    expect(legacy.pragma('user_version', { simple: true })).toBe(3);
    expect(legacy.prepare('SELECT * FROM documents').all()).toEqual([{ id: 'adventure', data: '{"themeId":"finsterwald"}' }]);
    expect(legacy.prepare('SELECT * FROM appearance_preferences').all()).toEqual([]);
    legacy.close();
  });
});
