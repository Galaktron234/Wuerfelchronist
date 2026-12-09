import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dnd2024 } from '../src';

// Nachgebaut nach dem Testcharakter Bobby (Barbar 1): Grundwerte, TP-Basis, Klasse, Spezies und Hintergrund stimmen mit D&D Beyond überein;
// die Modifikatoren sind nach dem bekannten Aufbau der v5-Schnittstelle ergänzt (echter Export stand nicht zur Verfügung).
const roh = JSON.parse(readFileSync(resolve(import.meta.dirname, 'fixtures/dndbeyond-bobby.json'), 'utf8'));

describe('D&D-Beyond-Import', () => {
  it('liest ID aus Link oder Zahl', () => {
    expect(dnd2024.dndBeyondId('https://www.dndbeyond.com/characters/174490214')).toBe('174490214');
    expect(dnd2024.dndBeyondId('https://www.dndbeyond.com/characters/174490214/builder')).toBe('174490214');
    expect(dnd2024.dndBeyondId('174490214')).toBe('174490214');
    expect(dnd2024.dndBeyondId('Bobby')).toBeNull();
  });

  it('wandelt Bobby um: Attribute mit Boni, TP, ungerüstete RK, Übungen', () => {
    const { held: h, pruefen } = dnd2024.dndBeyondZuHeld(roh);
    expect(h.name).toBe('Bobby');
    expect(h.attribute).toEqual({ str: 16, dex: 14, con: 15, int: 10, wis: 9, cha: 11 });
    expect(h.klassen).toEqual([{ name: 'Barbarian', stufe: 1, unterklasse: '' }]);
    expect(h.spezies).toBe('Human');
    expect(h.hintergrund).toBe('Farmer');
    expect(h.tpMax).toBe(12 + 2); // Basis + KON-Mod × Stufe
    expect(h.rk).toBe(10 + 2 + 2); // ungerüstete Verteidigung: 10 + GES + KON; Gegenstand 1234 nicht ausgerüstet
    expect(h.rettungswuerfe).toEqual(['str', 'con']);
    expect(h.fertigkeiten.map((f) => f.key).sort()).toEqual(['animal-handling', 'athletics', 'intimidation', 'nature']);
    expect(h.quelle).toBe('dndbeyond');
    expect(h.dndbeyondId).toBe('174490214');
    expect(pruefen).toContain('rk');
  });

  it('Rüstung, Schild und Überschreibungen', () => {
    const c = structuredClone(roh);
    c.data.inventory = [
      { equipped: true, definition: { id: 1, name: 'Chain Mail', armorClass: 16, armorTypeId: 3 } },
      { equipped: true, definition: { id: 2, name: 'Shield', armorClass: 2, armorTypeId: 4 } },
      { equipped: false, definition: { id: 3, name: 'Leather', armorClass: 11, armorTypeId: 1 } },
    ];
    c.data.overrideStats[0].value = 19;
    c.data.overrideHitPoints = 50;
    const { held: h } = dnd2024.dndBeyondZuHeld(c);
    expect(h.rk).toBe(18);
    expect(h.attribute.str).toBe(19);
    expect(h.tpMax).toBe(50);
  });

  it('lehnt andere Dateien ab', () => {
    expect(() => dnd2024.dndBeyondZuHeld({ foo: 1 })).toThrow(dnd2024.DndBeyondFehler);
    expect(() => dnd2024.dndBeyondZuHeld({ success: false, message: 'Unauthorized', data: null })).toThrow(dnd2024.DndBeyondFehler);
  });
});
