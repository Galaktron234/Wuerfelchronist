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

export const grundwerte = ['lep', 'asp', 'kap', 'ini', 'aw', 'vw', 'sk', 'zk', 'gs', 'rs', 'be'] as const;
export const werteNamen = { lep: 'LeP', asp: 'AsP', kap: 'KaP', ini: 'INI', aw: 'AW', vw: 'VW', sk: 'SK', zk: 'ZK', gs: 'GS', rs: 'RS', be: 'BE' };
const Vorlage = z.object({
  // Nur explizite Verweise auf den Ursprungskörper. Null Änderung bedeutet Übernahme.
  werte: z.partialRecord(z.enum([...DSA5_EIGENSCHAFTEN, ...grundwerte]), z.number().int()),
  angriffe: z.boolean(),
  sonderfertigkeiten: z.boolean(),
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
  vorlage: Vorlage.optional(),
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

export function fehlendeKampfwerte(k: Dsa5Kreatur): string[] {
  const fehlt: string[] = [];
  if (k.vorlage) fehlt.push('UK');
  if (k.lep == null || !Number.isSafeInteger(k.lep) || k.lep < 1) fehlt.push('LeP');
  if (!k.ini || !/^\d{1,6}(?:\s*\+\s*\d*W\d+)?$/i.test(k.ini.trim())) fehlt.push('INI');
  return fehlt;
}

export function fehlendeWerte(k: Dsa5Kreatur): string[] {
  const fehlt = fehlendeKampfwerte(k);
  for (const key of DSA5_EIGENSCHAFTEN) if (k.eigenschaften[key] == null) fehlt.push(key);
  for (const key of ['sk', 'zk', 'gs'] as const) if (k[key] == null) fehlt.push(werteNamen[key]);
  return fehlt;
}

export function mitUrsprung(quelle: Dsa5Kreatur, basis: Dsa5Kreatur): Dsa5Kreatur {
  const { vorlage, ...k } = structuredClone(quelle);
  if (!vorlage || basis.vorlage) throw new Error('Ein konkreter Ursprungskörper ist erforderlich.');
  const delta = vorlage.werte;
  for (const key of DSA5_EIGENSCHAFTEN) {
    const n = basis.eigenschaften[key];
    if (delta[key] != null && n != null) k.eigenschaften[key] = n + delta[key];
  }
  for (const key of grundwerte) {
    const d = delta[key];
    if (d == null) continue;
    if (key === 'ini') {
      const match = basis.ini?.trim().match(/^(\d+)(\s*\+\s*\d*W\d+)?$/i);
      if (match) k.ini = String(Number(match[1]) + d) + (match[2] ?? '');
    } else {
      const n = basis[key];
      if (n != null) k[key] = n + d;
    }
  }
  if (vorlage.angriffe) k.angriffe.push(...structuredClone(basis.angriffe));
  if (vorlage.sonderfertigkeiten) k.sonderfertigkeiten.push(...basis.sonderfertigkeiten);
  return k;
}

// Bereinigt Feldbezeichner, lässt Fußnoten im separat gespeicherten Quelltext stehen.
export function normalisiereWertezeile(line: string): string {
  return line.replace(/[−–]/g, '-')
    .replace(/\b(MU|KL|IN|CH|FF|GE|KO|KK|LeP|AsP|KaP|INI|VW|AW|SK|ZK|GS|RS\/BE|AT|PA|FK|TP|RW)(?:\s*[*¹²³]+)?(?:\s*:)?\s*(?=[-+\d(]|UK\b)/g, '$1 ');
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

  for (const raw of lines.slice(1)) {
    const line = normalisiereWertezeile(raw);
    let matched = false;
    for (const match of line.matchAll(/\b(MU|KL|IN|CH|FF|GE|KO|KK|LeP|AsP|KaP|INI|VW|AW|SK|ZK|GS|RS|BE)\s+\(?UK\b\s*([+-]\s*\d+)?\)?(?=\s|$)/g)) {
      const label = match[1]!;
      const key = grundwerte.find(x => werteNamen[x] === label) ?? label as keyof Dsa5Kreatur['eigenschaften'];
      k.vorlage ??= { werte: {}, angriffe: false, sonderfertigkeiten: false };
      k.vorlage.werte[key] = Number(match[2]?.replace(/\s/g, '') ?? 0);
      recognized.push('vorlage.' + key);
      matched = true;
    }
    for (const m of line.matchAll(/\b(MU|KL|IN|CH|FF|GE|KO|KK)\s+(\d{1,2})\b/g)) {
      k.eigenschaften[m[1] as keyof Dsa5Kreatur['eigenschaften']] = Number(m[2]);
      recognized.push(`eigenschaften.${m[1]}`);
      matched = true;
    }
    const pools: [RegExp, 'lep' | 'asp' | 'kap' | 'vw' | 'aw' | 'sk' | 'zk' | 'gs'][] = [
      [/\bLeP\s+([\d−–-]+)/i, 'lep'],
      [/\bAsP\s+([\d−–-]+)/i, 'asp'],
      [/\bKaP\s+([\d−–-]+)/i, 'kap'],
      [/\bVW\s+(\d+)/, 'vw'],
      [/\bAW\s+(\d+)/, 'aw'],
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
  if (k.vorlage) {
    k.vorlage.angriffe = /\b(?:AT|FK)\s*\(?UK\b/.test(text);
    k.vorlage.sonderfertigkeiten = k.sonderfertigkeiten.some(sf => /^wie UK$/i.test(sf));
    k.sonderfertigkeiten = k.sonderfertigkeiten.filter(sf => !/^wie UK$/i.test(sf));
  }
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
        if (v === null && k.vorlage?.werte[e as keyof Dsa5Kreatur['eigenschaften']] == null) out.push(warn('dsa5.kreatur.pflichtwerte', 'regel.wertFehlt', `eigenschaften.${e}`, { feld: e }));
      }
      const felder: [typeof grundwerte[number], string][] = [
        ['lep', 'LeP'],
        ['ini', 'INI'],
        ['sk', 'SK'],
        ['zk', 'ZK'],
        ['gs', 'GS'],
      ];
      for (const [f, label] of felder) {
        if (k[f] == null && k.vorlage?.werte[f] == null) out.push(warn('dsa5.kreatur.pflichtwerte', 'regel.wertFehlt', f, { feld: label }));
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
