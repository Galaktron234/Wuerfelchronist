import Database from 'better-sqlite3';

export type DB = Database.Database;

/**
 * Schema-Migrationen. Jede Migration läuft genau einmal; die Nummer steht in user_version.
 * V1 enthält das vollständige Ausgangsschema. Nach dem ersten Release neue Migrationen
 * nur anhängen, nie bestehende ändern.
 */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0,
    locale TEXT NOT NULL DEFAULT 'de',
    created_at TEXT NOT NULL
  );
  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE TABLE login_attempts (
    username TEXT NOT NULL COLLATE NOCASE,
    at TEXT NOT NULL
  );
  CREATE INDEX login_attempts_user ON login_attempts(username, at);

  -- Globale Änderungsnummer für den Abgleich (Pull ab Cursor).
  CREATE TABLE seq (id INTEGER PRIMARY KEY CHECK (id = 1), value INTEGER NOT NULL);
  INSERT INTO seq VALUES (1, 0);

  -- Abenteuerdaten eines SL: Kampagnen, Abenteuer, Szenen, NSCs, Notizen …
  CREATE TABLE documents (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id),
    type TEXT NOT NULL,
    system TEXT,
    parent_id TEXT,
    version INTEGER NOT NULL,
    data TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    updated_by_device TEXT,
    seq INTEGER NOT NULL
  );
  CREATE INDEX documents_owner_seq ON documents(owner_id, seq);

  -- Gemeinsame Bibliothek aller SL (Regeldaten, Werteblöcke, eigene Einträge).
  CREATE TABLE library (
    id TEXT PRIMARY KEY,
    system TEXT NOT NULL,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    origin TEXT NOT NULL,
    variant_of TEXT,
    ruleset_version TEXT,
    entry TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    seq INTEGER NOT NULL
  );
  CREATE INDEX library_system_kind ON library(system, kind);
  CREATE INDEX library_seq ON library(seq);
  CREATE VIRTUAL TABLE library_fts USING fts5(id UNINDEXED, name, tags, text, tokenize = 'unicode61 remove_diacritics 2');

  -- Eingespielte Regeldaten-Versionen.
  CREATE TABLE rulesets (
    system TEXT NOT NULL,
    version TEXT NOT NULL,
    imported_at TEXT NOT NULL,
    entry_count INTEGER NOT NULL,
    PRIMARY KEY (system, version)
  );

  -- Kennung des Datenstands. Ändert sich beim Zurückspielen einer Sicherung, damit
  -- Browser merken, dass sie neu abgleichen müssen.
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  INSERT INTO meta VALUES ('stand', lower(hex(randomblob(12))));
  `,
  `
  -- V2: Globale Würfelmerkmale. Keine Spieler-, Konto-, Kamera- oder Bilddaten in den Mustern.
  CREATE TABLE wuerfelmuster (
    id TEXT PRIMARY KEY,
    format INTEGER NOT NULL,
    art TEXT NOT NULL,
    wert INTEGER NOT NULL,
    merkmal TEXT NOT NULL,
    freigegeben INTEGER NOT NULL DEFAULT 0 CHECK (freigegeben IN (0, 1))
  );
  CREATE INDEX wuerfelmuster_status ON wuerfelmuster(format, freigegeben, art, wert);
  -- Separates, nicht mit Beiträgen verknüpftes Tageslimit gegen Überlastung der Prüfung.
  CREATE TABLE wuerfelmuster_limit (
    konto_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    anzahl INTEGER NOT NULL
  );
  `,
  `
  -- V3: Persönliche Darstellung, unabhängig von Abenteuerdaten und anderen Konten.
  CREATE TABLE appearance_preferences (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    theme_id TEXT NOT NULL CHECK (theme_id IN ('aventurien', 'duester')),
    allow_adventure_theme INTEGER NOT NULL CHECK (allow_adventure_theme IN (0, 1)),
    revision INTEGER NOT NULL CHECK (revision > 0)
  );
  `,
];

/** Kennung des aktuellen Datenstands. */
export function datenstand(db: DB): string {
  return (db.prepare("SELECT value FROM meta WHERE key = 'stand'").get() as { value: string }).value;
}

/** Neue Kennung vergeben, z. B. nach dem Zurückspielen einer Sicherung. */
export function neuerDatenstand(db: DB): string {
  const v = (db.prepare('SELECT lower(hex(randomblob(12))) v').get() as { v: string }).v;
  db.prepare("INSERT INTO meta (key, value) VALUES ('stand', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(v);
  return v;
}

export function openDatabase(file: string): DB {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  try {
    migrate(db);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export function migrate(db: DB): void {
  const current = db.pragma('user_version', { simple: true }) as number;
  if (current > MIGRATIONS.length) throw new Error('Datenbank stammt aus einer neueren Würfelchronist-Version.');
  for (let i = current; i < MIGRATIONS.length; i++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[i]!);
      db.pragma(`user_version = ${i + 1}`);
    })();
  }
}

export function nextSeq(db: DB): number {
  return (db.prepare('UPDATE seq SET value = value + 1 WHERE id = 1 RETURNING value').get() as { value: number }).value;
}
