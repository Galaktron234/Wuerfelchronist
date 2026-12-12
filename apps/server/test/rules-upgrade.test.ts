import { dnd2024, dsa5, type LibraryEntry } from '@wuerfelchronist/shared';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db/database';
import { getEntry, recordRuleset, upsertEntry } from '../src/library';
import { ensureRulesets, importSrd, SRD_IMPORT_REVISION, SRD_VERSION } from '../src/rules-import';

describe('Aktualisierung der Regeldaten-Darstellung', () => {
  it('erneuert alte SRD-Importe einmalig und erhält eigene Werteblöcke', () => {
    const db = openDatabase(':memory:');
    try {
      importSrd(db);
      // An existing marker without the corresponding rows must trigger a repair.
      recordRuleset(db, 'dsa5', dsa5.OPTOLITH_VERSION, 1);
      const id = 'dnd2024:srd:monster:adult-red-dragon';
      const original = getEntry(db, id)!;
      upsertEntry(db, { ...original, data: { ...original.data, hp: -123 } });
      const own: LibraryEntry = {
        id: 'dnd2024:eigen:upgrade-test', system: 'dnd2024', kind: 'kreatur', origin: 'manuell',
        name: 'Eigener Gegner', data: { ...dnd2024.parseDndStatblock('Eigener Gegner').value, hp: 77 }, tags: [], rulings: [], updatedAt: '2026-12-09',
      };
      upsertEntry(db, own);
      db.prepare('DELETE FROM meta WHERE key = ?').run(`import:dnd2024:${SRD_VERSION}`);

      ensureRulesets(db);

      expect(db.prepare("SELECT count(*) AS n FROM library WHERE system='dsa5' AND origin='regeldaten'").get()).toEqual({ n: 3451 });
      expect(getEntry(db, id)!.data).toEqual(original.data);
      expect(getEntry(db, id)!.data.damageImmunities).toEqual(['fire']);
      expect(getEntry(db, id)!.data.savingThrows).toMatchObject({ dex: 6 });
      expect(getEntry(db, own.id)).toEqual(own);
      expect(db.prepare('SELECT value FROM meta WHERE key = ?').get(`import:dnd2024:${SRD_VERSION}`)).toEqual({ value: SRD_IMPORT_REVISION });
      const seq = db.prepare('SELECT value FROM seq').get();
      ensureRulesets(db);
      expect(db.prepare('SELECT value FROM seq').get()).toEqual(seq);
    } finally {
      db.close();
    }
  }, 60000);
});
