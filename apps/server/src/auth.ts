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
// A precomputed Argon2id hash with the same parameters as hash() for real users.
// Unknown names must incur one verification, never an additional hash per request.
const DUMMY_PASSWORD_HASH = '$argon2id$v=19$m=19456,t=2,p=1$et3zLNngYUdY/CmjoTA6Bw$xs3m8GRPk+MRunasn0M0T7P4CK5Kjy54hf8gfsVECys';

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
  const passwordHash = await hash(password);
  db.transaction(() => writePassword(db, userId, passwordHash, behalten)).immediate();
}

/** Caller holds the transaction that binds the password update to session revocation. */
function writePassword(db: DB, userId: string, passwordHash: string, behalten?: string): void {
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, userId);
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(userId, behalten ?? '');
  db.prepare('DELETE FROM login_attempts WHERE username = (SELECT username FROM users WHERE id = ?)').run(userId);
}

export async function changePassword(db: DB, userId: string, currentPassword: string, password: string, behalten?: string): Promise<boolean> {
  if (password.length < 10) throw new Error('Passwort muss mindestens 10 Zeichen haben');
  const previous = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as { password_hash: string } | undefined;
  if (!previous || !(await verify(previous.password_hash, currentPassword))) return false;
  const passwordHash = await hash(password);
  return db.transaction(() => {
    const current = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as { password_hash: string } | undefined;
    if (current?.password_hash !== previous.password_hash) return false;
    writePassword(db, userId, passwordHash, behalten);
    return true;
  }).immediate();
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
  // Reserve before awaiting Argon2: concurrent requests count toward the same limit.
  const allowed = db.transaction(() => {
    db.prepare('DELETE FROM login_attempts WHERE username = ? AND at <= ?').run(username, since);
    const attempts = (db.prepare('SELECT COUNT(*) n FROM login_attempts WHERE username = ?').get(username) as { n: number }).n;
    if (attempts >= MAX_ATTEMPTS) return false;
    db.prepare('INSERT INTO login_attempts (username, at) VALUES (?, ?)').run(username, now.toISOString());
    return true;
  }).immediate();
  if (!allowed) return { ok: false, reason: 'gesperrt' };

  const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username) as UserRow | undefined;
  // Auch bei unbekanntem Namen gleich lange prüfen, damit Namen nicht erraten werden können.
  const valid = await verify(row?.password_hash ?? DUMMY_PASSWORD_HASH, password);
  if (!row || !valid) return { ok: false, reason: 'falsch' };
  return db.transaction((): LoginResult => {
    const current = db.prepare('SELECT * FROM users WHERE id = ?').get(row.id) as UserRow | undefined;
    // A password reset may have completed while verify() was running.
    if (!current || current.password_hash !== row.password_hash) return { ok: false, reason: 'falsch' };
    db.prepare('DELETE FROM login_attempts WHERE username = ?').run(username);
    const sessionId = randomBytes(32).toString('base64url');
    const expires = new Date(now.getTime() + SESSION_DAYS * 86_400_000).toISOString();
    db.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
      sessionId, row.id, now.toISOString(), expires,
    );
    return { ok: true, sessionId, user: toUser(current) };
  }).immediate();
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
