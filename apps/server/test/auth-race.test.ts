import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { createUser } from '../src/auth';
import { openDatabase } from '../src/db/database';

describe('Einrichtung und Kontobindung', () => {
  it('nur ein gleichzeitiger Setup-Aufruf kann das erste Administratorkonto anlegen', async () => {
    const db = openDatabase(':memory:');
    const app = buildApp({ db });
    try {
      const responses = await Promise.all(['anna', 'bea'].map((username) => app.inject({
        method: 'POST', url: '/api/setup', payload: { username, displayName: username, password: 'test-passwort-123' },
      })));
      expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 409]);
      expect(db.prepare('SELECT COUNT(*) n FROM users WHERE is_admin = 1').get()).toEqual({ n: 1 });
    } finally { await app.close(); db.close(); }
  });

  it('ein in einem anderen Tab gewechseltes Cookie darf alte Kontodaten nicht hochladen', async () => {
    const db = openDatabase(':memory:');
    const app = buildApp({ db });
    try {
      const a = await createUser(db, { username: 'anna', displayName: 'Anna', password: 'test-passwort-123' });
      const b = await createUser(db, { username: 'bea', displayName: 'Bea', password: 'test-passwort-123' });
      const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'bea', password: 'test-passwort-123' } });
      const cookie = String(login.headers['set-cookie']).split(';')[0]!;
      const payload = { deviceId: 'old-tab', cursor: 0, changes: [{ id: 'secret-a', type: 'szene', baseVersion: 0, data: { titel: 'Privat A' }, changedAt: '2026-12-09' }] };
      const wrong = await app.inject({ method: 'POST', url: '/api/sync', headers: { cookie, 'x-wuerfelchronist-account': a.id }, payload });
      expect(wrong.statusCode).toBe(409);
      expect(wrong.json().error).toBe('konto-gewechselt');
      expect(db.prepare('SELECT COUNT(*) n FROM documents').get()).toEqual({ n: 0 });
      const own = await app.inject({ method: 'POST', url: '/api/sync', headers: { cookie, 'x-wuerfelchronist-account': b.id }, payload: { deviceId: 'b', cursor: 0, changes: [] } });
      expect(own.statusCode).toBe(200);
    } finally { await app.close(); db.close(); }
  });
});
