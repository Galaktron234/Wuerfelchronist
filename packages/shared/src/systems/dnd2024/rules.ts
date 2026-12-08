/**
 * D&D (Regeln 2024): Auswertung analog gewürfelter Würfe und Begegnungsbewertung.
 *
 * Quellen:
 * - SRD 5.2.1 (CC-BY-4.0), Kapitel "Playing the Game": D20 Tests, Advantage/Disadvantage,
 *   Critical Hits, Proficiency Bonus.
 * - Dungeon Master's Guide 2024, "XP Budget per Character" (nicht im SRD; nur private Nutzung).
 *   Stichproben geprüft gegen dndbeyond.com (Stufe 5 mittel = 750) und blogofholding.com
 *   (hoch: Stufe 1 = 100, 5 = 1.100, 11 = 4.100, 17 = 11.700).
 */

export const SRD_URL = 'https://www.dndbeyond.com/srd';

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type Ability = (typeof ABILITIES)[number];

export class DndEingabeFehler extends Error {}

function pruefeW20(w: number): void {
  if (!Number.isInteger(w) || w < 1 || w > 20) throw new DndEingabeFehler(`Ungültiger W20: ${w}`);
}

/** Attributsmodifikator: (Wert − 10) / 2, abgerundet. */
export function abilityModifier(score: number): number {
  if (!Number.isInteger(score) || score < 1 || score > 30) {
    throw new DndEingabeFehler(`Attributswert außerhalb 1–30: ${score}`);
  }
  return Math.floor((score - 10) / 2);
}

/** Übungsbonus nach Charakterstufe: +2 bei Stufe 1–4, +3 bei 5–8 … +6 bei 17–20. */
export function proficiencyBonus(level: number): number {
  if (!Number.isInteger(level) || level < 1 || level > 20) {
    throw new DndEingabeFehler(`Stufe außerhalb 1–20: ${level}`);
  }
  return 2 + Math.floor((level - 1) / 4);
}

export type RollMode = 'normal' | 'vorteil' | 'nachteil';

export interface D20TestEingabe {
  kind: 'attribut' | 'rettungswurf' | 'angriff';
  /** Ein Wurf bei normal, zwei bei Vorteil oder Nachteil. */
  wuerfe: readonly number[];
  modus: RollMode;
  bonus: number;
  /** SG bzw. Rüstungsklasse. */
  ziel: number;
}

export interface D20TestErgebnis {
  gewerteterWurf: number;
  gesamt: number;
  erfolg: boolean;
  kritisch: boolean;
  /** Natürliche 1 bei Angriffen verfehlt immer. */
  automatischVerfehlt: boolean;
}

export function d20Test(e: D20TestEingabe): D20TestErgebnis {
  const erwartet = e.modus === 'normal' ? 1 : 2;
  if (e.wuerfe.length !== erwartet) {
    throw new DndEingabeFehler(`Erwartet ${erwartet} Würfe für Modus ${e.modus}`);
  }
  e.wuerfe.forEach(pruefeW20);
  const gewerteterWurf =
    e.modus === 'vorteil'
      ? Math.max(...e.wuerfe)
      : e.modus === 'nachteil'
        ? Math.min(...e.wuerfe)
        : e.wuerfe[0]!;
  const gesamt = gewerteterWurf + e.bonus;
  if (e.kind === 'angriff') {
    if (gewerteterWurf === 20) {
      return { gewerteterWurf, gesamt, erfolg: true, kritisch: true, automatischVerfehlt: false };
    }
    if (gewerteterWurf === 1) {
      return { gewerteterWurf, gesamt, erfolg: false, kritisch: false, automatischVerfehlt: true };
    }
  }
  return { gewerteterWurf, gesamt, erfolg: gesamt >= e.ziel, kritisch: false, automatischVerfehlt: false };
}

export type Difficulty = 'low' | 'moderate' | 'high';

/** XP-Budget pro Charakter nach DMG 2024, Index = Stufe − 1. */
const XP_BUDGET: readonly (readonly [number, number, number])[] = [
  [50, 75, 100],
  [100, 150, 200],
  [150, 225, 400],
  [250, 375, 500],
  [500, 750, 1100],
  [600, 1000, 1400],
  [750, 1300, 1700],
  [1000, 1700, 2100],
  [1300, 2000, 2600],
  [1600, 2300, 3100],
  [1900, 2900, 4100],
  [2200, 3700, 4700],
  [2600, 4200, 5400],
  [2900, 4900, 6200],
  [3300, 5400, 7800],
  [3800, 6100, 9800],
  [4500, 7200, 11700],
  [5000, 8700, 14200],
  [5500, 10700, 17200],
  [6400, 13200, 22000],
];

export function xpBudgetPerCharacter(level: number, difficulty: Difficulty): number {
  const row = XP_BUDGET[level - 1];
  if (!row) throw new DndEingabeFehler(`Stufe außerhalb 1–20: ${level}`);
  return row[difficulty === 'low' ? 0 : difficulty === 'moderate' ? 1 : 2];
}

export interface EncounterRating {
  gegnerXp: number;
  budget: Record<Difficulty, number>;
  /** Niedrigste Schwierigkeit, deren Budget die Gegner-EP nicht überschreiten. */
  einstufung: 'keine-gegner' | Difficulty | 'ueber-hoch';
}

export function rateEncounter(partyLevels: readonly number[], monsterXp: readonly number[]): EncounterRating {
  if (partyLevels.length === 0) throw new DndEingabeFehler('Gruppe ist leer');
  const budget = { low: 0, moderate: 0, high: 0 };
  for (const lvl of partyLevels) {
    budget.low += xpBudgetPerCharacter(lvl, 'low');
    budget.moderate += xpBudgetPerCharacter(lvl, 'moderate');
    budget.high += xpBudgetPerCharacter(lvl, 'high');
  }
  const gegnerXp = monsterXp.reduce((a, b) => a + b, 0);
  let einstufung: EncounterRating['einstufung'];
  if (gegnerXp === 0) einstufung = 'keine-gegner';
  else if (gegnerXp <= budget.low) einstufung = 'low';
  else if (gegnerXp <= budget.moderate) einstufung = 'moderate';
  else if (gegnerXp <= budget.high) einstufung = 'high';
  else einstufung = 'ueber-hoch';
  return { gegnerXp, budget, einstufung };
}
