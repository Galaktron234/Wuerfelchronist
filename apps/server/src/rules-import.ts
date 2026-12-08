import { dnd2024, type LibraryEntry } from '@slz/shared';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DB } from './db/database';
import { recordRuleset, upsertEntry } from './library';

export const SRD_VERSION = 'srd-5.2.1';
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
  })();
  return count;
}

/** Beim Start: fehlende Regeldaten einspielen. */
export function ensureRulesets(db: DB): void {
  const has = db.prepare('SELECT 1 FROM rulesets WHERE system = ? AND version = ?').get('dnd2024', SRD_VERSION);
  if (!has) {
    const n = importSrd(db);
    console.log(`SRD 5.2.1 eingespielt: ${n} Einträge`);
  }
}
