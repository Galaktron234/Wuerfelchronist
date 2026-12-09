import { hash, verify } from '@node-rs/argon2';
import { randomBytes, randomUUID } from 'node:crypto';
import type { DB } from './db/database';

export interface User {
  id: string;
  username: string;
  displayName: string;
  isAdmin: boolean;
  locale: 'de' | 'en';
}

const SESSION_DAYS = 30;
/** Login-Sperre: nach 5 Fehlversuchen innerhalb von 15 Minuten. */
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

interface UserRow {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  is_admin: number;
  locale: string;
}

const toUser = (r: UserRow): User => ({
  id: r.id,
  username: r.username,
  displayName: r.display_name,
  isAdmin: r.is_admin === 1,
  locale: r.locale === 'en' ? 'en' : 'de',
});

export async function createUser(
  db: DB,
  input: { username: string; displayName: string; password: string; isAdmin?: boolean },
): Promise<User> {
  if (input.password.length < 10) throw new Error('Passwort muss mindestens 10 Zeichen haben');
  const id = randomUUID();
  db.prepare(
    'INSERT INTO users (id, username, display_name, password_hash, is_admin, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(id, input.username, input.displayName, await hash(input.password), input.isAdmin ? 1 : 0, new Date().toISOString());
  return getUser(db, id)!;
}

/** Hashing happens before the transaction: exactly one caller can claim first setup. */
export async function createFirstUser(
  db: DB,
  input: { username: string; displayName: string; password: string },
): Promise<User | null> {
  if (input.password.length < 10) throw new Error('Passwort muss mindestens 10 Zeichen haben');
  const passwordHash = await hash(input.password);
  return db.transaction(() => {
    if (countUsers(db) !== 0) return null;
    const id = randomUUID();
    db.prepare(
      'INSERT INTO users (id, username, display_name, password_hash, is_admin, created_at) VALUES (?, ?, ?, ?, 1, ?)',
    ).run(id, input.username, input.displayName, passwordHash, new Date().toISOString());
    return getUser(db, id)!;
  })();
}

export function getUser(db: DB, id: string): User | null {
  const r = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  return r ? toUser(r) : null;
}

export function listUsers(db: DB): User[] {
  return (db.prepare('SELECT * FROM users ORDER BY username').all() as UserRow[]).map(toUser);
}

/** Setzt ein neues Passwort und meldet alle Sitzungen dieses Kontos ab (außer `behalten`). */
export async function setPassword(db: DB, userId: string, password: string, behalten?: string): Promise<void> {
  if (password.length < 10) throw new Error('Passwort muss mindestens 10 Zeichen haben');
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hash(password), userId);
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(userId, behalten ?? '');
  db.prepare('DELETE FROM login_attempts WHERE username = (SELECT username FROM users WHERE id = ?)').run(userId);
}

export async function checkPassword(db: DB, userId: string, password: string): Promise<boolean> {
  const r = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as { password_hash: string } | undefined;
  return r ? verify(r.password_hash, password) : false;
}

export function findUserByName(db: DB, username: string): User | null {
  const r = db.prepare('SELECT * FROM users WHERE username = ?').get(username) as UserRow | undefined;
  return r ? toUser(r) : null;
}

export function countUsers(db: DB): number {
  return (db.prepare('SELECT COUNT(*) n FROM users').get() as { n: number }).n;
}

export type LoginResult = { ok: true; sessionId: string; user: User } | { ok: false; reason: 'gesperrt' | 'falsch' };

export async function login(db: DB, username: string, password: string, now = new Date()): Promise<LoginResult> {
  const since = new Date(now.getTime() - LOCK_MINUTES * 60_000).toISOString();
  const attempts = (
    db.prepare('SELECT COUNT(*) n FROM login_attempts WHERE username = ? AND at > ?').get(username, since) as { n: number }
  ).n;
  if (attempts >= MAX_ATTEMPTS) return { ok: false, reason: 'gesperrt' };

  const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username) as UserRow | undefined;
  // Auch bei unbekanntem Namen gleich lange prüfen, damit Namen nicht erraten werden können.
  const valid = row
    ? await verify(row.password_hash, password)
    : (await verify(await hash('x'), password + 'y'), false);
  if (!row || !valid) {
    db.prepare('INSERT INTO login_attempts (username, at) VALUES (?, ?)').run(username, now.toISOString());
    return { ok: false, reason: 'falsch' };
  }
  db.prepare('DELETE FROM login_attempts WHERE username = ?').run(username);
  const sessionId = randomBytes(32).toString('base64url');
  const expires = new Date(now.getTime() + SESSION_DAYS * 86_400_000).toISOString();
  db.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
    sessionId,
    row.id,
    now.toISOString(),
    expires,
  );
  return { ok: true, sessionId, user: toUser(row) };
}

export function userForSession(db: DB, sessionId: string | undefined, now = new Date()): User | null {
  if (!sessionId) return null;
  const r = db
    .prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at > ?')
    .get(sessionId, now.toISOString()) as UserRow | undefined;
  return r ? toUser(r) : null;
}

export function logout(db: DB, sessionId: string): void {
  db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
}
