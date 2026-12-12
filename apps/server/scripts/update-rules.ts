import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { openDatabase } from '../src/db/database';
import { applyRulesets, readOptolithEntries, readSrd } from '../src/rules-import';
import { bestiary, downloadPage } from '../src/regelwiki';

/** Eigene SQLite-Datei für Fortsetzung und Prozesssperre, auch ohne systemd im Container. */
export async function updateRules(dataDir: string, offline: boolean, fetchPage = downloadPage, verbose = false) {
  mkdirSync(dataDir, { recursive: true });
  const cache = new Database(join(dataDir, 'regelwiki-cache.db'), { timeout: 0 });
  try {
    try {
      cache.exec('PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE; CREATE TABLE IF NOT EXISTS pages (url TEXT PRIMARY KEY, html TEXT, fetched INTEGER); COMMIT');
    } catch (error) {
      if (error instanceof Database.SqliteError && error.code === 'SQLITE_BUSY') throw new Error('Ein Regelupdate läuft bereits.');
      throw error;
    }
    console.log('Prüfe D&D SRD und DSA5 Optolith aus dem installierten Paket …');
    const batches = [readSrd(), readOptolithEntries()];
    if (!offline) {
      console.log('Lade das DSA5-Bestiarium. Der erste Abruf kann längere Zeit dauern.');
      const cached = cache.prepare('SELECT html FROM pages WHERE url = ? AND fetched > ?').pluck();
      const save = cache.prepare('INSERT OR REPLACE INTO pages VALUES (?, ?, ?)');
      const since = Date.now() - 24 * 3600_000;
      let next = 0;
      const wiki = await bestiary(async url => {
        const hit = cached.get(url, since) as string | undefined;
        if (hit) return hit;
        if (next > Date.now()) await wait(next - Date.now());
        next = Date.now() + 1000;
        const html = await fetchPage(url);
        if (html) save.run(url, html, Date.now());
        return html;
      }, console.log, verbose);
      batches.push(wiki);
    }
    const db = openDatabase(join(dataDir, 'wuerfelchronist.db'));
    try {
      for (const result of applyRulesets(db, batches)) {
        const { version, added, changed, unchanged, retained } = result;
        console.log(`${version} – ${added} neu, ${changed} aktualisiert, ${unchanged} unverändert, ${retained} ältere Einträge behalten`);
      }
    } finally { db.close(); }
    if (!offline) cache.exec('DELETE FROM pages; VACUUM');
  } finally { cache.close(); }
}
