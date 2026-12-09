import { dnd2024, dsa5, type LibraryEntry } from '@wuerfelchronist/shared';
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

/** Liest die SRD-5.2.1-Dateien und schreibt sie in die Bibliothek. */
export function importSrd(db: DB, dir = SRD_DIR): number {
  const now = new Date().toISOString();
  let count = 0;
  db.transaction(() => {
    for (const f of dnd2024.SRD_FILES) {
      const items = JSON.parse(readFileSync(resolve(dir, f.file), 'utf8')) as ({ index: string; name: string } & Record<string, unknown>)[];
      for (const item of items) {
        const entry: LibraryEntry =
          f.category === 'monster'
            ? dnd2024.srdMonsterToEntry(item as unknown as dnd2024.SrdMonster, SRD_VERSION, now)
            : dnd2024.srdSimpleToEntry(f.kind, f.category, item, SRD_VERSION, now);
        upsertEntry(db, entry);
        count++;
      }
    }
    recordRuleset(db, 'dnd2024', SRD_VERSION, count);
    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(SRD_IMPORT_KEY, SRD_IMPORT_REVISION);
  })();
  return count;
}

const OPTOLITH_DIR = resolve(import.meta.dirname, '../../../data/dsa5/optolith-1.5.2');
const OPTOLITH_LOOKUPS = ['Attributes', 'Books', 'Properties', 'Aspects', 'MagicalTraditions', 'BlessedTraditions', 'CombatTechniques', 'EquipmentGroups', 'Races', 'RaceVariants', 'Cultures', 'Professions', 'ProfessionVariants', 'ExperienceLevels', 'SkillGroups', 'HairColors', 'EyeColors', 'SocialStatuses'];

/** Liest die Optolith-Daten (YAML) aus dem Repo-Snapshot. */
export function readOptolith(dir = OPTOLITH_DIR): dsa5.OptolithData {
  const read = (lang: string, f: string): dsa5.OptolithRow[] => {
    const p = resolve(dir, lang, `${f}.yaml`);
    return existsSync(p) ? ((parseYaml(readFileSync(p, 'utf8'), { maxAliasCount: -1 }) ?? []) as dsa5.OptolithRow[]) : [];
  };
  const files = [...dsa5.OPTOLITH_FILES.map((f) => f.file), ...OPTOLITH_LOOKUPS];
  return Object.fromEntries(files.map((f) => [f, { univ: read('univ', f), de: read('de-DE', f), en: read('en-US', f) }]));
}

/** Spielt die DSA5-Regeldaten aus Optolith ein. */
export function importOptolith(db: DB, dir = OPTOLITH_DIR): number {
  const entries = dsa5.optolithToEntries(readOptolith(dir), new Date().toISOString());
  db.transaction(() => {
    for (const e of entries) upsertEntry(db, e);
    recordRuleset(db, 'dsa5', dsa5.OPTOLITH_VERSION, entries.length);
  })();
  return entries.length;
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
  const hasDsa = db.prepare('SELECT 1 FROM rulesets WHERE system = ? AND version = ?').get('dsa5', dsa5.OPTOLITH_VERSION);
  if (!hasDsa && existsSync(OPTOLITH_DIR)) {
    const n = importOptolith(db);
    console.log(`Optolith-Daten eingespielt: ${n} Einträge`);
  }
}
