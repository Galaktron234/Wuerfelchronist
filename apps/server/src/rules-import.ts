import { dnd2024, dsa5, normalizeLibraryEntry, type LibraryEntry } from '@wuerfelchronist/shared';
import { parse as parseYaml } from 'yaml';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DB } from './db/database';
import { recordRuleset, upsertEntry } from './library';

export const SRD_VERSION = 'srd-5.2.1';
/** Die Quelldaten bleiben gleich, ihre normalisierte Darstellung kann sich ändern. */
export const SRD_IMPORT_REVISION = '2';
const SRD_IMPORT_KEY = `import:dnd2024:${SRD_VERSION}`;
const SRD_DIR = resolve(import.meta.dirname, '../../../data/dnd2024/srd-5.2.1');

export function readSrd(dir = SRD_DIR): LibraryEntry[] {
  const now = new Date().toISOString();
  return dnd2024.SRD_FILES.flatMap(f => {
    const items = JSON.parse(readFileSync(resolve(dir, f.file), 'utf8')) as ({ index: string; name: string } & Record<string, unknown>)[];
    if (!items.length) throw new Error('Leere SRD-Datei: ' + f.file);
    return items.map(item => f.category === 'monster'
      ? dnd2024.srdMonsterToEntry(item as unknown as dnd2024.SrdMonster, SRD_VERSION, now)
      : dnd2024.srdSimpleToEntry(f.kind, f.category, item, SRD_VERSION, now));
  });
}

export function importSrd(db: DB, dir = SRD_DIR): number {
  const rows = readSrd(dir);
  applyRulesets(db, [rows]);
  return rows.length;
}

const OPTOLITH_DIR = resolve(import.meta.dirname, '../../../data/dsa5/optolith-1.5.2');
const OPTOLITH_LOOKUPS = ['Attributes', 'Books', 'Properties', 'Aspects', 'MagicalTraditions', 'BlessedTraditions', 'CombatTechniques', 'EquipmentGroups', 'Races', 'RaceVariants', 'Cultures', 'Professions', 'ProfessionVariants', 'ExperienceLevels', 'SkillGroups', 'HairColors', 'EyeColors', 'SocialStatuses'];

// Nur das mit dem Release fest installierte Regelpaket teilen. Eigene Verzeichnisse
// bleiben unabhängig und werden bei jedem expliziten Import erneut gelesen.
let bundledOptolith: dsa5.OptolithData | undefined;

export function readOptolith(dir = OPTOLITH_DIR): dsa5.OptolithData {
  if (dir === OPTOLITH_DIR && bundledOptolith) return bundledOptolith;
  const read = (lang: string, f: string): dsa5.OptolithRow[] => {
    const p = resolve(dir, lang, `${f}.yaml`);
    return existsSync(p) ? ((parseYaml(readFileSync(p, 'utf8'), { maxAliasCount: -1 }) ?? []) as dsa5.OptolithRow[]) : [];
  };
  const files = [...dsa5.OPTOLITH_FILES.map((f) => f.file), ...OPTOLITH_LOOKUPS];
  const data = Object.fromEntries(files.map((f) => [f, { univ: read('univ', f), de: read('de-DE', f), en: read('en-US', f) }]));
  if (dir === OPTOLITH_DIR) bundledOptolith = data;
  return data;
}

export function readOptolithEntries(dir = OPTOLITH_DIR): LibraryEntry[] {
  const entries = dsa5.optolithToEntries(readOptolith(dir), new Date().toISOString());
  if (!entries.length) throw new Error('Der Optolith-Import enthält keine DSA5-Regeldaten.');
  return entries;
}

export function importOptolith(db: DB, dir = OPTOLITH_DIR): number {
  const rows = readOptolithEntries(dir);
  applyRulesets(db, [rows]);
  return rows.length;
}

/** Erst nach dem Download sperren. Gleiche Einträge behalten Zeitstempel und Sync-Cursor. */
export function applyRulesets(db: DB, batches: LibraryEntry[][]) {
  const previous = db.prepare('SELECT entry, updated_at FROM library WHERE id = ?');
  const count = db.prepare("SELECT count(*) FROM library WHERE system = ? AND origin = 'regeldaten' AND ruleset_version = ?").pluck();
  const ids = new Set<string>();
  return db.transaction(() => batches.map(rows => {
    const first = rows[0];
    if (!first?.rulesetVersion) throw new Error('Leeres Regelwerk oder fehlende Version.');
    const { system, rulesetVersion: version } = first;
    let added = 0, changed = 0;
    for (const raw of rows) {
      const row = normalizeLibraryEntry(raw);
      if (row.system !== system || row.rulesetVersion !== version || row.origin !== 'regeldaten' || ids.has(row.id)) {
        throw new Error('Ungültiger oder doppelter Regeleintrag: ' + row.id);
      }
      ids.add(row.id);
      const old = previous.get(row.id) as { entry: string; updated_at: string } | undefined;
      if (old) {
        const saved = JSON.parse(old.entry) as LibraryEntry;
        if (saved.origin !== 'regeldaten' || saved.system !== system || saved.variantOf || saved.rulings.length) {
          throw new Error('Eigener Eintrag belegt die Regel-ID ' + row.id);
        }
        if (old.entry === JSON.stringify({ ...row, updatedAt: old.updated_at })) continue;
        changed++;
      } else added++;
      upsertEntry(db, row);
    }
    const total = count.get(system, version) as number;
    recordRuleset(db, system, version, total);
    if (version === SRD_VERSION) {
      db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .run(SRD_IMPORT_KEY, SRD_IMPORT_REVISION);
    }
    return { version, added, changed, unchanged: rows.length - added - changed, retained: total - rows.length };
  })).immediate();
}

/** Namen der DSA5-Regeldaten für die Prüfung von Werteblöcken. */
export function dsa5Regeldaten(db: DB): dsa5.Dsa5Regeldaten | null {
  const rows = db
    .prepare("SELECT kind, name FROM library WHERE system = 'dsa5' AND origin = 'regeldaten' AND kind IN ('sonderfertigkeit', 'zauber', 'liturgie')")
    .all() as { kind: string; name: string }[];
  if (rows.length === 0) return null;
  const sf = new Set<string>();
  const zauber = new Set<string>();
  for (const r of rows) (r.kind === 'sonderfertigkeit' ? sf : zauber).add(dsa5.normalisiereRegelname(r.name));
  return { sonderfertigkeiten: sf, zauber };
}

/** Beim Start: fehlende Regeldaten und veraltete Importdarstellungen einspielen. */
export function ensureRulesets(db: DB): void {
  const has = db.prepare('SELECT 1 FROM rulesets WHERE system = ? AND version = ?').get('dnd2024', SRD_VERSION);
  const revision = db.prepare('SELECT value FROM meta WHERE key = ?').get(SRD_IMPORT_KEY) as { value: string } | undefined;
  if (!has || revision?.value !== SRD_IMPORT_REVISION) {
    const n = importSrd(db);
    console.log(`SRD 5.2.1 eingespielt: ${n} Einträge`);
  }
  const dsa = db.prepare(`SELECT entry_count, (SELECT count(*) FROM library
    WHERE system = 'dsa5' AND origin = 'regeldaten' AND ruleset_version = ?) AS actual
    FROM rulesets WHERE system = 'dsa5' AND version = ?`).get(dsa5.OPTOLITH_VERSION, dsa5.OPTOLITH_VERSION) as { entry_count: number; actual: number } | undefined;
  if (!dsa || dsa.entry_count === 0 || dsa.actual < dsa.entry_count) {
    if (!existsSync(OPTOLITH_DIR)) {
      console.warn('DSA5-Regeldaten fehlen im Installationspaket. Vorhandene Bibliothek bleibt erhalten.');
      return;
    }
    const n = importOptolith(db);
    console.log(`Optolith-Daten eingespielt: ${n} Einträge`);
  }
}
