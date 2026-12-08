import { describe, expect, it } from 'vitest';
import { dnd2024 } from '../src';

describe('D&D 2024 Grundregeln', () => {
  it('Attributsmodifikator', () => {
    expect([1, 8, 9, 10, 11, 15, 20, 30].map(dnd2024.abilityModifier)).toEqual([-5, -1, -1, 0, 0, 2, 5, 10]);
  });
  it('Übungsbonus nach Stufe', () => {
    expect([1, 4, 5, 8, 9, 13, 17, 20].map(dnd2024.proficiencyBonus)).toEqual([2, 2, 3, 3, 4, 5, 6, 6]);
  });
  it('Vorteil nimmt den höheren Wurf', () => {
    const r = dnd2024.d20Test({ kind: 'attribut', wuerfe: [4, 15], modus: 'vorteil', bonus: 3, ziel: 15 });
    expect(r).toMatchObject({ gewerteterWurf: 15, gesamt: 18, erfolg: true });
  });
  it('Nachteil nimmt den niedrigeren Wurf', () => {
    const r = dnd2024.d20Test({ kind: 'rettungswurf', wuerfe: [4, 15], modus: 'nachteil', bonus: 3, ziel: 10 });
    expect(r).toMatchObject({ gewerteterWurf: 4, erfolg: false });
  });
  it('Natürliche 20 beim Angriff ist kritisch, 1 verfehlt', () => {
    expect(dnd2024.d20Test({ kind: 'angriff', wuerfe: [20], modus: 'normal', bonus: -5, ziel: 30 })).toMatchObject({ erfolg: true, kritisch: true });
    expect(dnd2024.d20Test({ kind: 'angriff', wuerfe: [1], modus: 'normal', bonus: 40, ziel: 10 })).toMatchObject({ erfolg: false, automatischVerfehlt: true });
  });
  it('Falsche Wurfanzahl wird abgelehnt', () => {
    expect(() => dnd2024.d20Test({ kind: 'angriff', wuerfe: [3], modus: 'vorteil', bonus: 0, ziel: 10 })).toThrow();
  });
  it('XP-Budget stimmt mit geprüften Stichproben überein', () => {
    expect(dnd2024.xpBudgetPerCharacter(5, 'moderate')).toBe(750);
    expect([1, 5, 11, 17].map((l) => dnd2024.xpBudgetPerCharacter(l, 'high'))).toEqual([100, 1100, 4100, 11700]);
  });
  it('Begegnung wird eingestuft', () => {
    // 4 Helden Stufe 3: niedrig 600, mittel 900, hoch 1600
    expect(dnd2024.rateEncounter([3, 3, 3, 3], [450, 450]).einstufung).toBe('moderate');
    expect(dnd2024.rateEncounter([3, 3, 3, 3], [1100, 450]).einstufung).toBe('high');
    expect(dnd2024.rateEncounter([3, 3, 3, 3], [1800]).einstufung).toBe('ueber-hoch');
    expect(dnd2024.rateEncounter([3, 3, 3, 3], []).einstufung).toBe('keine-gegner');
  });
});
