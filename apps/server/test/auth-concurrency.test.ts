import { beforeEach, describe, expect, it, vi } from 'vitest';

const cryptoMocks = vi.hoisted(() => ({
  hash: vi.fn(async (password: string) => `hash:${password}`),
  verify: vi.fn(async (hash: string, password: string) => hash === `hash:${password}`),
}));
vi.mock('@node-rs/argon2', () => cryptoMocks);

import { changePassword, createUser, login, setPassword, userForSession } from '../src/auth';
import { openDatabase } from '../src/db/database';

beforeEach(() => {
  cryptoMocks.hash.mockReset().mockImplementation(async (password: string) => `hash:${password}`);
  cryptoMocks.verify.mockReset().mockImplementation(async (hash: string, password: string) => hash === `hash:${password}`);
});

describe('Login bei gleichzeitigen Anfragen', () => {
  it('reserviert höchstens fünf Prüfungen, bevor Argon2 abgeschlossen ist', async () => {
    const db = openDatabase(':memory:');
    try {
      await createUser(db, { username: 'admin', displayName: 'Admin', password: 'old-password' });
      const finish: ((value: boolean) => void)[] = [];
      cryptoMocks.verify.mockImplementation(() => new Promise<boolean>((resolve) => finish.push(resolve)));
      const pending = Array.from({ length: 10 }, (_, i) => login(db, i % 2 ? 'ADMIN' : 'admin', 'wrong'));
      expect(finish).toHaveLength(5);
      finish.forEach((resolve) => resolve(false));
      const results = await Promise.all(pending);
      expect(results.filter((r) => !r.ok && r.reason === 'falsch')).toHaveLength(5);
      expect(results.filter((r) => !r.ok && r.reason === 'gesperrt')).toHaveLength(5);
      expect(db.prepare('SELECT COUNT(*) n FROM login_attempts').get()).toEqual({ n: 5 });
    } finally { db.close(); }
  });

  it('legt nach einem abgeschlossenen Passwortreset keine Sitzung für das alte Passwort an', async () => {
    const db = openDatabase(':memory:');
    try {
      const user = await createUser(db, { username: 'admin', displayName: 'Admin', password: 'old-password' });
      let finish!: (value: boolean) => void;
      cryptoMocks.verify.mockImplementationOnce(() => new Promise<boolean>((resolve) => { finish = resolve; }));
      const pending = login(db, 'admin', 'old-password');
      await setPassword(db, user.id, 'new-password');
      finish(true);
      expect(await pending).toEqual({ ok: false, reason: 'falsch' });
      expect(db.prepare('SELECT COUNT(*) n FROM sessions').get()).toEqual({ n: 0 });
      const fresh = await login(db, 'admin', 'new-password');
      expect(fresh.ok).toBe(true);
      if (fresh.ok) expect(userForSession(db, fresh.sessionId)?.id).toBe(user.id);
    } finally { db.close(); }
  });

  it('prüft bekannte und unbekannte Namen jeweils einmal ohne zusätzlichen Hash', async () => {
    const db = openDatabase(':memory:');
    try {
      await createUser(db, { username: 'admin', displayName: 'Admin', password: 'old-password' });
      cryptoMocks.hash.mockClear();
      cryptoMocks.verify.mockClear();
      await login(db, 'admin', 'wrong');
      await login(db, 'absent', 'wrong');
      expect(cryptoMocks.hash).not.toHaveBeenCalled();
      expect(cryptoMocks.verify).toHaveBeenCalledTimes(2);
    } finally { db.close(); }
  });

  it('überschreibt einen zwischenzeitlichen Adminreset nicht mit einer bereits laufenden Passwortänderung', async () => {
    const db = openDatabase(':memory:');
    try {
      const user = await createUser(db, { username: 'admin', displayName: 'Admin', password: 'old-password' });
      let finish!: (value: string) => void;
      cryptoMocks.hash.mockImplementationOnce(() => new Promise<string>((resolve) => { finish = resolve; }));
      const pending = changePassword(db, user.id, 'old-password', 'user-password');
      await vi.waitFor(() => expect(finish).toBeDefined());
      await setPassword(db, user.id, 'admin-password');
      finish('hash:user-password');
      expect(await pending).toBe(false);
      expect((await login(db, 'admin', 'admin-password')).ok).toBe(true);
      expect(await login(db, 'admin', 'user-password')).toEqual({ ok: false, reason: 'falsch' });
    } finally { db.close(); }
  });

  it('behält beim normalen Passwortwechsel nur die eigene aktuelle Sitzung', async () => {
    const db = openDatabase(':memory:');
    try {
      const user = await createUser(db, { username: 'admin', displayName: 'Admin', password: 'old-password' });
      const keep = await login(db, 'admin', 'old-password');
      const other = await login(db, 'admin', 'old-password');
      if (!keep.ok || !other.ok) throw new Error('Expected authenticated sessions');
      expect(await changePassword(db, user.id, 'old-password', 'new-password', keep.sessionId)).toBe(true);
      expect(userForSession(db, keep.sessionId)?.id).toBe(user.id);
      expect(userForSession(db, other.sessionId)).toBeNull();
      expect(await changePassword(db, user.id, 'old-password', 'another-password')).toBe(false);
    } finally { db.close(); }
  });

  it('gibt die Sperre nach Ablauf frei und bereinigt alte Versuche', async () => {
    const db = openDatabase(':memory:');
    try {
      const now = new Date('2026-12-10T10:00:00Z');
      for (let i = 0; i < 5; i++) await login(db, 'absent', 'wrong', now);
      expect(await login(db, 'absent', 'wrong', now)).toEqual({ ok: false, reason: 'gesperrt' });
      expect(await login(db, 'absent', 'wrong', new Date(now.getTime() + 15 * 60_000))).toEqual({ ok: false, reason: 'falsch' });
      expect(db.prepare('SELECT COUNT(*) n FROM login_attempts').get()).toEqual({ n: 1 });
    } finally { db.close(); }
  });
});
