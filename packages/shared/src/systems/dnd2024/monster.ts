import { z } from 'zod';
import type { Rule, RuleIssue } from '../../rules/engine';
import { abilityModifier, SRD_URL } from './rules';

/** Normalisierter Werteblock eines Monsters nach Regeln 2024. */
export const DndMonster = z.object({
  size: z.string().optional(),
  type: z.string().optional(),
  alignment: z.string().optional(),
  ac: z.number().int().nullable(),
  hp: z.number().int().nullable(),
  hpFormula: z.string().optional(),
  initiative: z.number().int().nullable().optional(),
  speed: z.record(z.string(), z.union([z.string(), z.boolean()])).default({}),
  savingThrows: z.record(z.string(), z.number()).default({}),
  skills: z.record(z.string(), z.number()).default({}),
  damageVulnerabilities: z.array(z.string()).default([]),
  damageResistances: z.array(z.string()).default([]),
  damageImmunities: z.array(z.string()).default([]),
  conditionImmunities: z.array(z.string()).default([]),
  senses: z.record(z.string(), z.union([z.string(), z.number()])).default({}),
  languages: z.string().default(''),
  gear: z.string().default(''),
  /** Unveränderte Details aus eingefügten Werteblöcken, auch bei unbekannten Schreibweisen. */
  details: z.record(z.string(), z.string()).default({}),
  unparsed: z.array(z.string()).default([]),
  rawText: z.string().optional(),
  /** Originale SRD-Daten erhalten zusätzliche Felder wie Gestalten und EP im Hort. */
  sourceData: z.record(z.string(), z.unknown()).optional(),
  abilities: z.object({
    str: z.number().int().nullable(),
    dex: z.number().int().nullable(),
    con: z.number().int().nullable(),
    int: z.number().int().nullable(),
    wis: z.number().int().nullable(),
    cha: z.number().int().nullable(),
  }),
  /** Herausforderungsgrad als Zahl (0.125 = 1/8). */
  cr: z.number().nullable(),
  xp: z.number().int().nullable(),
  xpInLair: z.number().int().nullable().default(null),
  forms: z.array(z.string()).default([]),
  proficiencyBonus: z.number().int().nullable(),
  traits: z.array(z.object({ name: z.string(), desc: z.string() })).default([]),
  actions: z.array(z.object({ name: z.string(), desc: z.string() })).default([]),
  bonusActions: z.array(z.object({ name: z.string(), desc: z.string() })).default([]),
  reactions: z.array(z.object({ name: z.string(), desc: z.string() })).default([]),
  legendaryActions: z.array(z.object({ name: z.string(), desc: z.string() })).default([]),
});
export type DndMonster = z.infer<typeof DndMonster>;

/** EP nach Herausforderungsgrad, SRD 5.2.1 "Experience Points by Challenge Rating". */
export const XP_BY_CR: ReadonlyMap<number, number> = new Map([
  [0, 10],
  [0.125, 25],
  [0.25, 50],
  [0.5, 100],
  [1, 200],
  [2, 450],
  [3, 700],
  [4, 1100],
  [5, 1800],
  [6, 2300],
  [7, 2900],
  [8, 3900],
  [9, 5000],
  [10, 5900],
  [11, 7200],
  [12, 8400],
  [13, 10000],
  [14, 11500],
  [15, 13000],
  [16, 15000],
  [17, 18000],
  [18, 20000],
  [19, 22000],
  [20, 25000],
  [21, 33000],
  [22, 41000],
  [23, 50000],
  [24, 62000],
  [25, 75000],
  [26, 90000],
  [27, 105000],
  [28, 120000],
  [29, 135000],
  [30, 155000],
]);

/** Übungsbonus nach Herausforderungsgrad: +2 bis HG 4, dann alle 4 HG +1. */
export function proficiencyByCr(cr: number): number {
  if (cr < 5) return 2;
  return 2 + Math.ceil((cr - 4) / 4);
}

function issue(ruleId: string, messageKey: string, path: string, params?: RuleIssue['params']): RuleIssue {
  return { ruleId, severity: 'warnung', messageKey, path, params, sourceUrl: SRD_URL };
}

export const dndMonsterRules: Rule<DndMonster>[] = [
  {
    id: 'dnd2024.monster.pflichtwerte',
    description: 'RK, TP, HG und alle sechs Attribute müssen angegeben sein.',
    check(m) {
      const out: RuleIssue[] = [];
      if (m.ac === null) out.push(issue('dnd2024.monster.pflichtwerte', 'regel.wertFehlt', 'ac', { feld: 'RK' }));
      if (m.hp === null) out.push(issue('dnd2024.monster.pflichtwerte', 'regel.wertFehlt', 'hp', { feld: 'TP' }));
      if (m.cr === null) out.push(issue('dnd2024.monster.pflichtwerte', 'regel.wertFehlt', 'cr', { feld: 'HG' }));
      for (const [k, v] of Object.entries(m.abilities)) {
        if (v === null) out.push(issue('dnd2024.monster.pflichtwerte', 'regel.wertFehlt', `abilities.${k}`, { feld: k.toUpperCase() }));
      }
      return out;
    },
  },
  {
    id: 'dnd2024.monster.ep-zu-hg',
    description: 'Die EP müssen zum Herausforderungsgrad passen.',
    check(m) {
      if (m.cr === null || m.xp === null) return [];
      const expected = XP_BY_CR.get(m.cr);
      // HG 0 darf 0 oder 10 EP geben (SRD: "0 or 10").
      if (m.cr === 0 && (m.xp === 0 || m.xp === 10)) return [];
      if (expected === undefined) {
        return [issue('dnd2024.monster.ep-zu-hg', 'dnd.hgUnbekannt', 'cr', { hg: m.cr })];
      }
      return m.xp === expected
        ? []
        : [issue('dnd2024.monster.ep-zu-hg', 'dnd.epPasstNicht', 'xp', { ep: m.xp, erwartet: expected, hg: m.cr })];
    },
  },
  {
    id: 'dnd2024.monster.uebungsbonus',
    description: 'Der Übungsbonus muss zum Herausforderungsgrad passen.',
    check(m) {
      if (m.cr === null || m.proficiencyBonus === null) return [];
      const expected = proficiencyByCr(m.cr);
      return m.proficiencyBonus === expected
        ? []
        : [
            issue('dnd2024.monster.uebungsbonus', 'dnd.ubPasstNicht', 'proficiencyBonus', {
              wert: m.proficiencyBonus,
              erwartet: expected,
            }),
          ];
    },
  },
  {
    id: 'dnd2024.monster.attributsbereich',
    description: 'Attributswerte liegen zwischen 1 und 30.',
    check(m) {
      const out: RuleIssue[] = [];
      for (const [k, v] of Object.entries(m.abilities)) {
        if (v !== null && (v < 1 || v > 30)) {
          out.push(issue('dnd2024.monster.attributsbereich', 'dnd.attributBereich', `abilities.${k}`, { wert: v }));
        }
      }
      return out;
    },
  },
];

/** Modifikator für die Anzeige, z. B. "+3" oder "−1". */
export function formatModifier(score: number | null): string {
  if (score === null) return '–';
  // Regelabweichungen werden als Warnung angezeigt, dürfen die Detailansicht aber nicht abstürzen lassen.
  if (!Number.isInteger(score) || score < 1 || score > 30) return '–';
  const m = abilityModifier(score);
  return m >= 0 ? `+${m}` : `−${Math.abs(m)}`;
}
