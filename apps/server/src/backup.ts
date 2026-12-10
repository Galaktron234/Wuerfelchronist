import { copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';
import Database from 'better-sqlite3';
import { neuerDatenstand, openDatabase, type DB } from './db/database';

/**
 * Datensicherung auf dem Server: eine konsistente Kopie der SQLite-Datei (online, ohne
 * Anhalten des Servers), gzip-komprimiert, eine Datei pro Tag. Die ältesten Sicherungen
 * über die Aufbewahrung hinaus werden gelöscht.
 */

export const AUFBEWAHRUNG_TAGE = 14;
/** Dateinamenskonvention für Würfelchronist-Datenbanksicherungen. */
const MUSTER = /^wuerfelchronist-(\d{4}-\d{2}-\d{2})(?:-(\d{6}))?\.db\.gz$/;

export interface Sicherung {
  datei: string;
  datum: string;
  groesse: number;
  erstellt: string;
}

/** Datum und Uhrzeit in der Zeitzone des Servers (TZ), z. B. 2026-12-09 / 031500. */
function stempel(now: Date): { tag: string; zeit: string } {
  const p = (n: number) => String(n).padStart(2, '0');
  return {
    tag: `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`,
    zeit: `${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`,
  };
}

export function sicherungenAuflisten(dir: string): Sicherung[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map((datei) => ({ datei, m: MUSTER.exec(datei) }))
    .filter((x): x is { datei: string; m: RegExpExecArray } => x.m !== null)
    .map(({ datei, m }) => {
      const st = statSync(resolve(dir, datei));
      return { datei, datum: m[1]!, groesse: st.size, erstellt: st.mtime.toISOString() };
    })
    .sort((a, b) => b.datum.localeCompare(a.datum) || b.erstellt.localeCompare(a.erstellt) || b.datei.localeCompare(a.datei));
}

/**
 * Legt eine Sicherung an. Planmäßig (täglich) heißt sie nach dem Tag und ersetzt eine
 * frühere vom selben Tag; von Hand angelegte bekommen zusätzlich die Uhrzeit.
 */
export async function sicherungAnlegen(db: DB, dir: string, opts: { now?: Date; vonHand?: boolean } = {}): Promise<Sicherung> {
  const now = opts.now ?? new Date();
  mkdirSync(dir, { recursive: true });
  const { tag, zeit } = stempel(now);
  const name = opts.vonHand ? `wuerfelchronist-${tag}-${zeit}.db.gz` : `wuerfelchronist-${tag}.db.gz`;
  const roh = resolve(dir, `.${name}.tmp-db`);
  const tmp = resolve(dir, `.${name}.tmp`);
  try {
    await db.backup(roh);
    // Prüfen, ob die Kopie lesbar ist, bevor sie als Sicherung gilt.
    const probe = new Database(roh, { readonly: true });
    const ok = probe.pragma('quick_check', { simple: true });
    probe.close();
    if (ok !== 'ok') throw new Error(`Sicherung fehlerhaft: ${String(ok)}`);
    await pipeline(createReadStream(roh), createGzip({ level: 9 }), createWriteStream(tmp));
    renameSync(tmp, resolve(dir, name));
  } finally {
    for (const f of [roh, `${roh}-wal`, `${roh}-shm`, tmp]) rmSync(f, { force: true });
  }
  aufraeumen(dir);
  return sicherungenAuflisten(dir).find((s) => s.datei === name)!;
}

/** Behält die Sicherungen der letzten AUFBEWAHRUNG_TAGE Tage (je Tag alle Dateien). */
export function aufraeumen(dir: string, tage = AUFBEWAHRUNG_TAGE): string[] {
  const alle = sicherungenAuflisten(dir);
  const behalten = new Set([...new Set(alle.map((s) => s.datum))].slice(0, tage));
  const weg = alle.filter((s) => !behalten.has(s.datum));
  for (const s of weg) rmSync(resolve(dir, s.datei), { force: true });
  return weg.map((s) => s.datei);
}

/**
 * Spielt eine Sicherung zurück. Nur bei angehaltenem Server aufrufen. Die bisherige
 * Datenbank bleibt als wuerfelchronist.db.vor-wiederherstellung-<zeit> liegen.
 */
export async function sicherungEinspielen(sicherung: string, dbDatei: string): Promise<string> {
  if (!existsSync(sicherung)) throw new Error(`Sicherung nicht gefunden: ${sicherung}`);
  const verzeichnis = mkdtempSync(resolve(dirname(dbDatei), '.wiederherstellung-'));
  const tmp = resolve(verzeichnis, 'datenbank.db');
  try {
    await pipeline(createReadStream(sicherung), createGunzip(), createWriteStream(tmp, { mode: 0o600 }));
    const probe = new Database(tmp, { readonly: true });
    try {
      if (probe.pragma('quick_check', { simple: true }) !== 'ok') throw new Error('Sicherung ist beschädigt.');
      const schema = Number(probe.pragma('user_version', { simple: true }));
      if (schema < 1)
        throw new Error('Keine Würfelchronist-Datenbank.');
      // Auch eine beliebige, technisch intakte SQLite-Datei ist keine gültige Sicherung.
      for (const t of ['users', 'sessions', 'documents', 'library', 'seq', 'rulesets', 'meta', ...(schema >= 2 ? ['wuerfelmuster', 'wuerfelmuster_limit'] : []), ...(schema >= 3 ? ['appearance_preferences'] : [])]) {
        if (!probe.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(t))
          throw new Error(`Ungültige Würfelchronist-Sicherung: Tabelle ${t} fehlt.`);
      }
    } finally { probe.close(); }
    // Migration und neuer Datenstand müssen gelingen, bevor die bisherige DB ersetzt wird.
    const neu = openDatabase(tmp);
    try { neuerDatenstand(neu); neu.pragma('wal_checkpoint(TRUNCATE)'); } finally { neu.close(); }
    let alt = '';
    if (existsSync(dbDatei)) {
      // Der Dienst muss gestoppt sein. Eventuelle WAL-Daten vor dem Kopieren einarbeiten.
      const bisher = new Database(dbDatei);
      try {
        const result = bisher.pragma('wal_checkpoint(TRUNCATE)') as { busy: number }[];
        if (result.some((r) => r.busy)) throw new Error('Datenbank wird noch benutzt.');
      } finally { bisher.close(); }
      alt = `${dbDatei}.vor-wiederherstellung-${stempel(new Date()).tag}-${stempel(new Date()).zeit}-${Date.now()}`;
      copyFileSync(dbDatei, alt);
    }
    for (const s of ['-wal', '-shm']) rmSync(dbDatei + s, { force: true });
    renameSync(tmp, dbDatei);
    return alt;
  } finally { rmSync(verzeichnis, { recursive: true, force: true }); }
}

/** Millisekunden bis zur nächsten Uhrzeit stunde:00 (Zeitzone des Servers). */
export function msBis(stunde: number, now = new Date()): number {
  const ziel = new Date(now);
  ziel.setHours(stunde, 0, 0, 0);
  if (ziel <= now) ziel.setDate(ziel.getDate() + 1);
  return ziel.getTime() - now.getTime();
}

/**
 * Startet die tägliche Sicherung. Fehlt die heutige Sicherung beim Start, wird sie gleich
 * angelegt, damit ein Server, der nachts aus war, trotzdem täglich sichert.
 */
export function taeglicheSicherung(db: DB, dir: string, stunde = 3, log: (m: string) => void = console.log): () => void {
  let timer: NodeJS.Timeout | undefined;
  const lauf = async () => {
    try {
      const s = await sicherungAnlegen(db, dir);
      log(`Sicherung angelegt: ${s.datei} (${(s.groesse / 1e6).toFixed(1)} MB)`);
    } catch (e) {
      console.error('Sicherung fehlgeschlagen:', e);
    }
  };
  const planen = () => {
    timer = setTimeout(async () => {
      await lauf();
      planen();
    }, msBis(stunde));
  };
  const heute = stempel(new Date()).tag;
  if (!sicherungenAuflisten(dir).some((s) => s.datum === heute)) void lauf();
  planen();
  return () => clearTimeout(timer);
}
