import { z } from 'zod';
import type { Rule, RuleIssue } from '../../rules/engine';
import type { ParseResult } from '../dnd2024/statblock-parser';
import { DSA5_EIGENSCHAFTEN, REGELWIKI } from './probe';
import { normalisiereRegelname } from './optolith';

/**
 * DSA5-Kreatur bzw. Gegner-Werteblock.
 * Feldnamen sind fachlich; die Werte kommen aus Regelwiki, Regelwerk oder eigener Quelle.
 */

const Wert = z.number().int().nullable();

export const Dsa5Angriff = z.object({
  name: z.string(),
  at: Wert,
  pa: Wert.optional(),
  fk: Wert.optional(),
  tp: z.string().nullable(),
  rw: z.string().optional(),
  zusatz: z.string().optional(),
});

export const Dsa5Kreatur = z.object({
  eigenschaften: z.object(
    Object.fromEntries(DSA5_EIGENSCHAFTEN.map((e) => [e, Wert])) as Record<
      (typeof DSA5_EIGENSCHAFTEN)[number],
      typeof Wert
    >,
  ),
  lep: Wert,
  asp: Wert.optional(),
  kap: Wert.optional(),
  /** Initiative als Text, z. B. "13+1W6". */
  ini: z.string().nullable(),
  vw: Wert.optional(),
  aw: Wert.optional(),
  sk: Wert,
  zk: Wert,
  gs: Wert,
  rs: Wert.optional(),
  be: Wert.optional(),
  angriffe: z.array(Dsa5Angriff).default([]),
  sonderfertigkeiten: z.array(z.string()).default([]),
  zauber: z.array(z.object({ name: z.string(), fw: Wert })).default([]),
  typus: z.string().optional(),
  notizen: z.string().optional(),
});
export type Dsa5Kreatur = z.infer<typeof Dsa5Kreatur>;

export function leereKreatur(): Dsa5Kreatur {
  return {
    eigenschaften: { MU: null, KL: null, IN: null, CH: null, FF: null, GE: null, KO: null, KK: null },
    lep: null,
    ini: null,
    sk: null,
    zk: null,
    gs: null,
    angriffe: [],
    sonderfertigkeiten: [],
    zauber: [],
  };
}

const MINUS = /[−–]/g;
const toInt = (s: string | undefined): number | null => {
  if (s === undefined) return null;
  const t = s.replace(MINUS, '-').trim();
  return /^-?\d+$/.test(t) ? Number(t) : null;
};

/**
 * Parser für eingefügte DSA5-Wertebläcke, wie sie im Regelwiki und in den Regelwerken stehen.
 * Erkennt Zeilen wie "MU 14 KL 10 …", "LeP 30 AsP – INI 13+1W6", "Biss: AT 12 TP 1W6+2 RW kurz".
 */
export function parseDsa5Werteblock(text: string): ParseResult<Dsa5Kreatur> {
  const k = leereKreatur();
  const recognized: string[] = [];
  const unsure: string[] = [];
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const name = lines[0] ?? null;
  if (name) recognized.push('name');

  for (const line of lines.slice(1)) {
    let matched = false;
    for (const m of line.matchAll(/\b(MU|KL|IN|CH|FF|GE|KO|KK)\s+(\d{1,2})\b/g)) {
      k.eigenschaften[m[1] as keyof Dsa5Kreatur['eigenschaften']] = Number(m[2]);
      recognized.push(`eigenschaften.${m[1]}`);
      matched = true;
    }
    const pools: [RegExp, 'lep' | 'asp' | 'kap' | 'vw' | 'sk' | 'zk' | 'gs'][] = [
      [/\bLeP\s+([\d−–-]+)/i, 'lep'],
      [/\bAsP\s+([\d−–-]+)/i, 'asp'],
      [/\bKaP\s+([\d−–-]+)/i, 'kap'],
      [/\bVW\s+(\d+)/, 'vw'],
      [/\bSK\s+(-?\d+)/, 'sk'],
      [/\bZK\s+(-?\d+)/, 'zk'],
      [/\bGS\s+(\d+)/, 'gs'],
    ];
    for (const [re, key] of pools) {
      const m = line.match(re);
      if (m) {
        // "–" bedeutet: Wert existiert für diese Kreatur nicht.
        k[key] = toInt(m[1]);
        recognized.push(key);
        matched = true;
      }
    }
    const ini = line.match(/\bINI\s+(\d+\s*\+\s*\d*W\d+|\d+)/i);
    if (ini) {
      k.ini = ini[1]!.replace(/\s+/g, '');
      recognized.push('ini');
      matched = true;
    }
    const rs = line.match(/\bRS\/BE\s+(\d+)\s*\/\s*(\d+)/i);
    if (rs) {
      k.rs = Number(rs[1]);
      k.be = Number(rs[2]);
      recognized.push('rs', 'be');
      matched = true;
    }
    const atk = line.match(/^([^:]{1,60}):\s*(.*\b(?:AT|FK)\s+\d+.*)$/);
    if (atk) {
      const body = atk[2]!;
      k.angriffe.push({
        name: atk[1]!.trim(),
        at: toInt(body.match(/\bAT\s+(\d+)/)?.[1]),
        pa: toInt(body.match(/\bPA\s+(\d+)/)?.[1]),
        fk: toInt(body.match(/\bFK\s+(\d+)/)?.[1]),
        tp: body.match(/\bTP\s+([0-9W+\-−]+)/)?.[1]?.replace(MINUS, '-') ?? null,
        rw: body.match(/\bRW\s+([^\s,;]+)/)?.[1],
      });
      recognized.push('angriffe');
      matched = true;
    }
    const sf = line.match(/^Sonderfertigkeiten:\s*(.+)$/i);
    if (sf) {
      k.sonderfertigkeiten = sf[1]!.split(',').map((s) => s.trim()).filter(Boolean);
      recognized.push('sonderfertigkeiten');
      matched = true;
    }
    const z = line.match(/^Zauber:\s*(.+)$/i);
    if (z) {
      k.zauber = z[1]!.split(',').map((s) => {
        const m = s.trim().match(/^(.+?)\s+(\d+)$/);
        return m ? { name: m[1]!, fw: Number(m[2]) } : { name: s.trim(), fw: null };
      });
      recognized.push('zauber');
      matched = true;
    }
    const ty = line.match(/^Typus:\s*(.+)$/i);
    if (ty) {
      k.typus = ty[1]!.trim();
      recognized.push('typus');
      matched = true;
    }
    if (!matched) unsure.push(line);
  }
  for (const [e, v] of Object.entries(k.eigenschaften)) if (v === null) unsure.push(`eigenschaften.${e}`);
  for (const f of ['lep', 'ini', 'sk', 'zk', 'gs'] as const) if (k[f] === null) unsure.push(f);
  return { name, value: k, recognized: [...new Set(recognized)], unsure: [...new Set(unsure)] };
}

/** Regeldaten, gegen die geprüft wird (aus der Optolith-Datenbank). */
/** Namen in Vergleichsform (siehe normalisiereRegelname). */
export interface Dsa5Regeldaten {
  sonderfertigkeiten: ReadonlySet<string>;
  zauber: ReadonlySet<string>;
}

const warn = (ruleId: string, messageKey: string, path: string, params?: RuleIssue['params']): RuleIssue => ({
  ruleId,
  severity: 'warnung',
  messageKey,
  path,
  params,
  sourceUrl: REGELWIKI,
});

export const dsa5KreaturRules: Rule<Dsa5Kreatur, Dsa5Regeldaten | null>[] = [
  {
    id: 'dsa5.kreatur.pflichtwerte',
    description: 'Eigenschaften, LeP, INI, SK, ZK und GS müssen angegeben sein.',
    check(k) {
      const out: RuleIssue[] = [];
      for (const [e, v] of Object.entries(k.eigenschaften)) {
        if (v === null) out.push(warn('dsa5.kreatur.pflichtwerte', 'regel.wertFehlt', `eigenschaften.${e}`, { feld: e }));
      }
      const felder: [keyof Dsa5Kreatur, string][] = [
        ['lep', 'LeP'],
        ['ini', 'INI'],
        ['sk', 'SK'],
        ['zk', 'ZK'],
        ['gs', 'GS'],
      ];
      for (const [f, label] of felder) {
        if (k[f] === null || k[f] === undefined) out.push(warn('dsa5.kreatur.pflichtwerte', 'regel.wertFehlt', f, { feld: label }));
      }
      return out;
    },
  },
  {
    id: 'dsa5.kreatur.angriff',
    description: 'Jeder Angriff braucht AT oder FK und TP.',
    check(k) {
      const out: RuleIssue[] = [];
      k.angriffe.forEach((a, i) => {
        if (a.at === null && (a.fk === null || a.fk === undefined)) {
          out.push(warn('dsa5.kreatur.angriff', 'regel.wertFehlt', `angriffe.${i}.at`, { feld: `AT (${a.name})` }));
        }
        if (a.tp === null) out.push(warn('dsa5.kreatur.angriff', 'regel.wertFehlt', `angriffe.${i}.tp`, { feld: `TP (${a.name})` }));
      });
      return out;
    },
  },
  {
    id: 'dsa5.kreatur.unbekannt',
    description: 'Sonderfertigkeiten und Zauber müssen in den Regeldaten vorkommen.',
    check(k, ctx) {
      if (!ctx.data) return [];
      const out: RuleIssue[] = [];
      k.sonderfertigkeiten.forEach((sf, i) => {
        if (!ctx.data!.sonderfertigkeiten.has(normalisiereRegelname(sf))) {
          out.push(warn('dsa5.kreatur.unbekannt', 'dsa5.sfUnbekannt', `sonderfertigkeiten.${i}`, { name: sf }));
        }
      });
      k.zauber.forEach((z, i) => {
        if (!ctx.data!.zauber.has(normalisiereRegelname(z.name))) {
          out.push(warn('dsa5.kreatur.unbekannt', 'dsa5.zauberUnbekannt', `zauber.${i}`, { name: z.name }));
        }
      });
      return out;
    },
  },
];
