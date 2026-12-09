import { describe, expect, it } from 'vitest';
import { dnd2024 } from '../src';

const held = dnd2024.DndHeld.parse({
  name: 'Mira', klassen: [{ name: 'Rogue', stufe: 5 }], attribute: { str: 8, dex: 17, con: 14, int: 12, wis: 13, cha: 10 }, tpMax: 38, rk: 15,
  rettungswuerfe: ['dex', 'int'], fertigkeiten: [{ key: 'stealth', stufe: 'experte' }, { key: 'perception', stufe: 'geuebt' }],
});

describe('D&D-Held', () => {
  it('rechnet Übungsbonus, Fertigkeiten, Rettungswürfe und passive Wahrnehmung', () => {
    expect(dnd2024.gesamtStufe(held)).toBe(5);
    expect(dnd2024.uebungsbonus(held)).toBe(3);
    expect(dnd2024.fertigkeitsBonus(held, 'stealth')).toBe(3 + 6); // GES +3, Expertise 2×3
    expect(dnd2024.fertigkeitsBonus(held, 'athletics')).toBe(-1);
    expect(dnd2024.rettungswurfBonus(held, 'dex')).toBe(6);
    expect(dnd2024.rettungswurfBonus(held, 'wis')).toBe(1);
    expect(dnd2024.passiveWahrnehmung(held)).toBe(10 + 1 + 3);
    expect(dnd2024.initiative(held)).toBe(3);
    expect(dnd2024.initiative({ ...held, initiativeBonus: 6 })).toBe(6);
  });

  it('gibt Hinweise statt zu blockieren', () => {
    expect(dnd2024.dndHeldHinweise(held)).toEqual([]);
    const h = { ...held, attribute: { ...held.attribute, str: 22 }, klassen: [{ name: 'Rogue', stufe: 15, unterklasse: '' }, { name: 'Fighter', stufe: 7, unterklasse: '' }] };
    expect(dnd2024.dndHeldHinweise(h).map((x) => x.feld)).toEqual(['str', 'klassen']);
  });
});

it('Fertigkeitstabelle stimmt mit der Probenliste überein', async () => {
  const { DND_SKILLS } = await import('../src');
  expect(DND_SKILLS.map((s) => `${s.key}:${s.ability}`).sort()).toEqual(Object.entries(dnd2024.DND_FERTIGKEIT_ATTRIBUT).map(([k, a]) => `${k}:${a}`).sort());
});
