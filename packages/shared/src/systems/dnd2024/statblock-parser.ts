import type { DndMonster } from './monster';

/**
 * Parser für eingefügte Monster-Werteblöcke im Format der Regeln 2024
 * (z. B. aus dem SRD-5.2.1-PDF oder dem Monster Manual 2025).
 *
 * Der Parser rät nichts: Was er nicht sicher erkennt, bleibt leer und wird gemeldet.
 */

export interface ParseResult<T> {
  name: string | null;
  value: T;
  /** Felder, die erkannt wurden. */
  recognized: string[];
  /** Felder oder Zeilen, die nicht oder nicht sicher erkannt wurden. */
  unsure: string[];
}

const MINUS = /[−–]/g;
const num = (s: string) => Number(s.replace(MINUS, '-').replace(/[,.](?=\d{3}\b)/g, ''));

function parseCr(s: string): number | null {
  const t = s.trim();
  if (/^\d+\/\d+$/.test(t)) {
    const [a, b] = t.split('/').map(Number);
    return a! / b!;
  }
  return /^\d+$/.test(t) ? Number(t) : null;
}

const SECTION_HEADERS: Record<string, keyof Pick<DndMonster, 'traits' | 'actions' | 'bonusActions' | 'reactions' | 'legendaryActions'>> = {
  traits: 'traits',
  actions: 'actions',
  'bonus actions': 'bonusActions',
  reactions: 'reactions',
  'legendary actions': 'legendaryActions',
};

export function parseDndStatblock(text: string): ParseResult<DndMonster> {
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const recognized: string[] = [];
  const unsure: string[] = [];
  const m: DndMonster = {
    ac: null,
    hp: null,
    initiative: null,
    speed: {},
    savingThrows: {},
    skills: {},
    damageVulnerabilities: [],
    damageResistances: [],
    damageImmunities: [],
    conditionImmunities: [],
    senses: {},
    languages: '',
    gear: '',
    details: {},
    unparsed: [],
    rawText: text,
    abilities: { str: null, dex: null, con: null, int: null, wis: null, cha: null },
    cr: null,
    xp: null,
    xpInLair: null,
    forms: [],
    proficiencyBonus: null,
    traits: [],
    actions: [],
    bonusActions: [],
    reactions: [],
    legendaryActions: [],
  };
  const name = lines[0] ?? null;
  if (name) recognized.push('name');

  const typeLine = lines[1];
  const tm = typeLine?.match(/^(Tiny|Small|Medium|Large|Huge|Gargantuan)(?:\s+or\s+\w+)?\s+(.+?),\s*(.+)$/i);
  if (tm) {
    m.size = tm[1];
    m.type = tm[2];
    m.alignment = tm[3];
    recognized.push('size', 'type', 'alignment');
  }

  let section: (typeof SECTION_HEADERS)[string] | null = null;
  for (const line of lines.slice(tm ? 2 : 1)) {
    const lower = line.toLowerCase();
    if (lower in SECTION_HEADERS) {
      section = SECTION_HEADERS[lower]!;
      continue;
    }
    if (section) {
      const am = line.match(/^([^.]{1,80})\.\s+(.+)$/);
      if (am) m[section].push({ name: am[1]!.trim(), desc: am[2]!.trim() });
      else {
        const last = m[section].at(-1);
        if (last) last.desc += ' ' + line;
        else unsure.push(line);
      }
      continue;
    }

    let matched = false;
    const ac = line.match(/\bAC\s+(\d+)/i);
    if (ac) {
      m.ac = num(ac[1]!);
      recognized.push('ac');
      matched = true;
    }
    const ini = line.match(/\bInitiative\s+([+\-−–]\d+)/i);
    if (ini) {
      m.initiative = num(ini[1]!);
      recognized.push('initiative');
      matched = true;
    }
    const hp = line.match(/^HP\s+(\d+)(?:\s*\(([^)]+)\))?/i);
    if (hp) {
      m.hp = num(hp[1]!);
      if (hp[2]) m.hpFormula = hp[2].replace(MINUS, '-');
      recognized.push('hp');
      matched = true;
    }
    const sp = line.match(/^Speed\s+(.+)$/i);
    if (sp) {
      for (const part of sp[1]!.split(',')) {
        const p = part.trim();
        const pm = p.match(/^(Fly|Swim|Climb|Burrow)\s+(.+)$/i);
        if (pm) m.speed[pm[1]!.toLowerCase()] = pm[2]!;
        else if (p) m.speed.walk = p;
      }
      recognized.push('speed');
      matched = true;
    }
    for (const ab of line.matchAll(/\b(Str|Dex|Con|Int|Wis|Cha)\s+(\d{1,2})\b(?:\s+([+\-−–]\d+)\s+([+\-−–]\d+))?/gi)) {
      const key = ab[1]!.toLowerCase() as keyof DndMonster['abilities'];
      m.abilities[key] = num(ab[2]!);
      if (ab[4]) m.savingThrows[key] = num(ab[4]);
      recognized.push(`abilities.${key}`);
      matched = true;
    }
    const cr = line.match(/^CR\s+([\d/]+)(?:\s*\(XP\s+([\d,.]+)(?:[^;)]*)?(?:;\s*PB\s+([+\-−–]?\d+))?\))?/i);
    if (cr) {
      m.cr = parseCr(cr[1]!);
      if (m.cr === null) unsure.push(line);
      else recognized.push('cr');
      if (cr[2]) {
        m.xp = num(cr[2]);
        recognized.push('xp');
      }
      if (cr[3]) {
        m.proficiencyBonus = num(cr[3]);
        recognized.push('proficiencyBonus');
      }
      const lair = line.match(/\bor\s+([\d,.]+)\s+in\s+(?:its\s+)?lair\b/i);
      if (lair) { m.xpInLair = num(lair[1]!); recognized.push('xpInLair'); }
      matched = true;
    }
    const detail = line.match(/^(Saving Throws|Skills|Gear|Senses|Languages|(?:Damage )?Resistances|(?:Damage |Condition )?Immunities|(?:Damage )?Vulnerabilities)\s+(.+)$/i);
    if (detail) {
      const label = detail[1]!;
      const value = detail[2]!;
      m.details[label] = value;
      const kind = label.toLowerCase();
      if (kind === 'saving throws' || kind === 'skills') {
        const values = kind === 'skills' ? m.skills : m.savingThrows;
        for (const entry of value.split(',')) {
          const bonus = entry.trim().match(/^(.+?)\s+([+\-−–]?\d+)$/);
          if (bonus) values[kind === 'skills' ? bonus[1]! : bonus[1]!.toLowerCase()] = num(bonus[2]!);
        }
      } else if (kind === 'languages') m.languages = value;
      else if (kind === 'gear') m.gear = value;
      else if (kind.endsWith('resistances')) m.damageResistances.push(value);
      else if (kind.endsWith('vulnerabilities')) m.damageVulnerabilities.push(value);
      else if (kind === 'condition immunities') m.conditionImmunities.push(value);
      else if (kind.endsWith('immunities')) {
        // 2024: "Immunities Poison; Exhaustion, Poisoned". Keep wording/qualifiers intact.
        for (const part of value.split(';').map((v) => v.trim()).filter(Boolean)) {
          const condition = /\b(charmed|deafened|exhaustion|frightened|grappled|incapacitated|invisible|paralyzed|petrified|poisoned|prone|restrained|stunned|unconscious)\b/i.test(part);
          (condition && kind !== 'damage immunities' ? m.conditionImmunities : m.damageImmunities).push(part);
        }
      } else if (kind === 'senses') {
        for (const part of value.split(/[;,]/).map((v) => v.trim()).filter(Boolean)) {
          const sense = part.match(/^(.+?)\s+(\d+.*)$/);
          if (sense) m.senses[sense[1]!] = sense[2]!;
        }
      }
      recognized.push('details');
      matched = true;
    }
    if (/^(?:MOD\s+SAVE\s*)+$/i.test(line)) matched = true;
    if (!matched) {
      unsure.push(line);
      m.unparsed.push(line);
    }
  }

  for (const k of ['ac', 'hp', 'cr'] as const) if (m[k] === null) unsure.push(k);
  for (const [k, v] of Object.entries(m.abilities)) if (v === null) unsure.push(`abilities.${k}`);

  return { name, value: m, recognized: [...new Set(recognized)], unsure };
}
