import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkAll, dnd2024 } from '../src';

const dir = fileURLToPath(new URL('../../../data/dnd2024/srd-5.2.1/', import.meta.url));
const monsters = JSON.parse(readFileSync(dir + '5e-SRD-Monsters.json', 'utf8')) as dnd2024.SrdMonster[];

describe('SRD-5.2.1-Monster', () => {
  it('erhält Immunitäten, Rettungswürfe, Fertigkeiten und Sinne sowie die vollständigen Quelldaten', () => {
    const source = monsters.find((m) => m.index === 'adult-red-dragon')!;
    const m = dnd2024.srdMonsterToDnd(source);
    expect(m.damageImmunities).toEqual(['fire']);
    expect(m.savingThrows.dex).toBe(6);
    expect(m.skills.Perception).toBe(13);
    expect(m.senses.passive_perception).toBe(23);
    expect(m.languages).toBe('Common, Draconic');
    expect(m.sourceData).toEqual(source);
    const skeleton = dnd2024.srdMonsterToDnd(monsters.find((x) => x.index === 'skeleton')!);
    expect(skeleton.damageVulnerabilities).toEqual(['bludgeoning']);
    expect(skeleton.conditionImmunities).toContain('Poisoned');
  });
  it('enthält über 300 Monster', () => {
    expect(monsters.length).toBeGreaterThan(300);
  });

  it('alle Monster lassen sich umwandeln und erfüllen das Schema', () => {
    for (const m of monsters) {
      const parsed = dnd2024.DndMonster.safeParse(dnd2024.srdMonsterToDnd(m));
      expect(parsed.success, m.name).toBe(true);
    }
  });

  it('Regelprüfung: fast alle SRD-Monster sind ohne Warnung', () => {
    const mitWarnung = monsters
      .map((m) => ({ name: m.name, r: checkAll(dnd2024.srdMonsterToDnd(m), m.index, dnd2024.dndMonsterRules, { data: undefined }) }))
      .filter((x) => !x.r.ok);
    // Die Quelldaten enthalten einzelne Abweichungen (z. B. HG 12 mit 8.000 statt 8.400 EP).
    // Genau solche Fälle soll die Regelprüfung sichtbar machen.
    expect(mitWarnung.length).toBeLessThan(5);
    for (const x of mitWarnung) {
      expect(x.r.open.every((i) => i.ruleId === 'dnd2024.monster.ep-zu-hg')).toBe(true);
    }
  });

  it('EP-Tabelle stimmt mit der Mehrheit der Daten überein', () => {
    for (const [cr, xp] of dnd2024.XP_BY_CR) {
      const fits = monsters.filter((m) => m.challenge_rating === cr);
      if (fits.length === 0) continue;
      const matching = fits.filter((m) => m.xp === xp || (cr === 0 && m.xp === 0));
      expect(matching.length / fits.length, `HG ${cr}`).toBeGreaterThanOrEqual(0.5);
    }
  });

  it('erzeugt Bibliothekseinträge mit Quelle und Lizenz', () => {
    const e = dnd2024.srdMonsterToEntry(monsters[0]!, 'srd-5.2.1', '2026-12-08T00:00:00Z');
    expect(e.id).toBe('dnd2024:srd:monster:aboleth');
    expect(e.source?.license).toContain('CC-BY-4.0');
  });
});
