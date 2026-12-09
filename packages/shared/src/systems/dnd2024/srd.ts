import type { LibraryEntry } from '../../model/library';
import type { DndMonster } from './monster';

/**
 * Umwandlung der SRD-5.2.1-Daten aus dem Projekt 5e-bits/5e-database (Ordner src/2024/en)
 * in Bibliothekseinträge. Die SRD-Inhalte stehen unter CC-BY-4.0.
 */

export const SRD_SOURCE = {
  title: 'System Reference Document 5.2.1',
  url: 'https://www.dndbeyond.com/srd',
  license:
    'This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, licensed under CC-BY-4.0.',
} as const;

interface SrdNamedDesc {
  name: string;
  desc?: string;
  description?: string;
}

export interface SrdMonster {
  index: string;
  name: string;
  size?: string;
  type?: string;
  alignment?: string;
  armor_class?: { value: number }[];
  hit_points?: number;
  hit_dice?: string;
  hit_points_roll?: string;
  speed?: Record<string, string | boolean>;
  proficiencies?: { value: number; proficiency: { index: string; name: string } }[];
  damage_vulnerabilities?: string[];
  damage_resistances?: string[];
  damage_immunities?: string[];
  condition_immunities?: { name: string }[];
  senses?: Record<string, string | number>;
  languages?: string;
  gear?: string;
  strength?: number;
  dexterity?: number;
  constitution?: number;
  intelligence?: number;
  wisdom?: number;
  charisma?: number;
  challenge_rating?: number;
  xp?: number;
  xp_in_lair?: number;
  forms?: { name: string }[];
  proficiency_bonus?: number;
  special_abilities?: SrdNamedDesc[];
  actions?: SrdNamedDesc[];
  bonus_actions?: SrdNamedDesc[];
  reactions?: SrdNamedDesc[];
  legendary_actions?: SrdNamedDesc[];
}

const nd = (list: SrdNamedDesc[] | undefined) =>
  (list ?? []).map((a) => ({ name: a.name, desc: a.desc ?? a.description ?? '' }));

export function srdMonsterToDnd(m: SrdMonster): DndMonster {
  return {
    size: m.size,
    type: m.type,
    alignment: m.alignment,
    ac: m.armor_class?.[0]?.value ?? null,
    hp: m.hit_points ?? null,
    hpFormula: m.hit_points_roll ?? m.hit_dice,
    initiative: null,
    speed: m.speed ?? {},
    savingThrows: Object.fromEntries((m.proficiencies ?? []).filter((p) => p.proficiency.index.startsWith('saving-throw-')).map((p) => [p.proficiency.index.slice('saving-throw-'.length), p.value])),
    skills: Object.fromEntries((m.proficiencies ?? []).filter((p) => p.proficiency.index.startsWith('skill-')).map((p) => [p.proficiency.name.replace(/^Skill:\s*/i, ''), p.value])),
    damageVulnerabilities: [...(m.damage_vulnerabilities ?? [])],
    damageResistances: [...(m.damage_resistances ?? [])],
    damageImmunities: [...(m.damage_immunities ?? [])],
    conditionImmunities: (m.condition_immunities ?? []).map((c) => c.name),
    senses: { ...(m.senses ?? {}) },
    languages: m.languages ?? '',
    gear: m.gear ?? '',
    details: {},
    unparsed: [],
    sourceData: { ...m },
    abilities: {
      str: m.strength ?? null,
      dex: m.dexterity ?? null,
      con: m.constitution ?? null,
      int: m.intelligence ?? null,
      wis: m.wisdom ?? null,
      cha: m.charisma ?? null,
    },
    cr: m.challenge_rating ?? null,
    xp: m.xp ?? null,
    xpInLair: m.xp_in_lair ?? null,
    forms: (m.forms ?? []).map((f) => f.name),
    proficiencyBonus: m.proficiency_bonus ?? null,
    traits: nd(m.special_abilities),
    actions: nd(m.actions),
    bonusActions: nd(m.bonus_actions),
    reactions: nd(m.reactions),
    legendaryActions: nd(m.legendary_actions),
  };
}

export function srdMonsterToEntry(m: SrdMonster, rulesetVersion: string, now: string): LibraryEntry {
  return {
    id: `dnd2024:srd:monster:${m.index}`,
    system: 'dnd2024',
    kind: 'kreatur',
    name: m.name,
    origin: 'regeldaten',
    source: { ...SRD_SOURCE },
    tags: [m.type, m.size].filter((x): x is string => Boolean(x)),
    data: srdMonsterToDnd(m) as unknown as Record<string, unknown>,
    rulings: [],
    rulesetVersion,
    updatedAt: now,
  };
}

/** Einfache Kategorien (Zauber, Zustände, Gegenstände …) werden mit ihren Rohdaten übernommen. */
export function srdSimpleToEntry(
  kind: LibraryEntry['kind'],
  category: string,
  item: { index: string; name: string } & Record<string, unknown>,
  rulesetVersion: string,
  now: string,
): LibraryEntry {
  const { index, name, url: _url, ...rest } = item;
  return {
    id: `dnd2024:srd:${category}:${index}`,
    system: 'dnd2024',
    kind,
    name,
    origin: 'regeldaten',
    source: { ...SRD_SOURCE },
    tags: [],
    data: rest,
    rulings: [],
    rulesetVersion,
    updatedAt: now,
  };
}

/** Welche SRD-Datei welcher Bibliotheksart entspricht. */
export const SRD_FILES: readonly { file: string; category: string; kind: LibraryEntry['kind'] }[] = [
  { file: '5e-SRD-Monsters.json', category: 'monster', kind: 'kreatur' },
  { file: '5e-SRD-Spells.json', category: 'spell', kind: 'zauber' },
  { file: '5e-SRD-Conditions.json', category: 'condition', kind: 'zustand' },
  { file: '5e-SRD-Equipment.json', category: 'equipment', kind: 'gegenstand' },
  { file: '5e-SRD-Magic-Items.json', category: 'magic-item', kind: 'magischer-gegenstand' },
  { file: '5e-SRD-Feats.json', category: 'feat', kind: 'talentmerkmal' },
  { file: '5e-SRD-Classes.json', category: 'class', kind: 'klasse' },
  { file: '5e-SRD-Species.json', category: 'species', kind: 'spezies' },
  { file: '5e-SRD-Backgrounds.json', category: 'background', kind: 'hintergrund' },
  { file: '5e-SRD-Skills.json', category: 'skill', kind: 'talent' },
  { file: '5e-SRD-Weapon-Mastery-Properties.json', category: 'weapon-mastery', kind: 'regel' },
  { file: '5e-SRD-Weapon-Properties.json', category: 'weapon-property', kind: 'regel' },
];
