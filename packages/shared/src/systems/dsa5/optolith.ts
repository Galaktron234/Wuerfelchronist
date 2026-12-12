import type { EntryKind, LibraryEntry } from '../../model/library';

/**
 * Umwandlung der statischen Optolith-Daten (Version 1.5.x, Ordner univ/de-DE/en-US)
 * in Bibliothekseinträge. Jede Datei ist eine Liste von Objekten mit `id`;
 * `univ` enthält sprachunabhängige Werte, die Sprachordner Namen und Texte.
 */

export type OptolithRow = { id: string | number } & Record<string, unknown>;
export interface OptolithFile {
  univ: OptolithRow[];
  de: OptolithRow[];
  en: OptolithRow[];
}
/** Dateiname (ohne .yaml) → Inhalt. Fehlende univ-Dateien sind leere Listen. */
export type OptolithData = Record<string, OptolithFile>;

export const OPTOLITH_VERSION = 'optolith-1.5.2';

/** Welche Datei in welche Bibliotheksart fällt, mit Schlagwort für die Unterart. */
export const OPTOLITH_FILES: { file: string; kind: EntryKind | ((u: OptolithRow) => EntryKind | null); tag: string }[] = [
  { file: 'Spells', kind: 'zauber', tag: 'zauberspruch' },
  { file: 'Cantrips', kind: 'zauber', tag: 'zaubertrick' },
  { file: 'Rituals', kind: 'zauber', tag: 'ritual' },
  { file: 'RogueSpells', kind: 'zauber', tag: 'schelmenzauber' },
  { file: 'Curses', kind: 'zauber', tag: 'hexenfluch' },
  { file: 'ElvenMagicalSongs', kind: 'zauber', tag: 'elfenlied' },
  { file: 'MagicalDances', kind: 'zauber', tag: 'zaubertanz' },
  { file: 'MagicalMelodies', kind: 'zauber', tag: 'zaubermelodie' },
  { file: 'DominationRituals', kind: 'zauber', tag: 'herrschaftsritual' },
  { file: 'AnimistForces', kind: 'zauber', tag: 'animistenkraft' },
  { file: 'GeodeRituals', kind: 'zauber', tag: 'geodenritual' },
  { file: 'ZibiljaRituals', kind: 'zauber', tag: 'zibiljaritual' },
  { file: 'LiturgicalChants', kind: 'liturgie', tag: 'liturgie' },
  { file: 'Ceremonies', kind: 'liturgie', tag: 'zeremonie' },
  { file: 'Blessings', kind: 'liturgie', tag: 'segen' },
  { file: 'SpecialAbilities', kind: 'sonderfertigkeit', tag: 'sonderfertigkeit' },
  { file: 'Advantages', kind: 'vorteil', tag: 'vorteil' },
  { file: 'Disadvantages', kind: 'nachteil', tag: 'nachteil' },
  { file: 'Skills', kind: 'talent', tag: 'talent' },
  { file: 'Equipment', kind: equipmentKind, tag: 'ausruestung' },
  { file: 'Conditions', kind: 'zustand', tag: 'zustand' },
  { file: 'States', kind: 'zustand', tag: 'status' },
];

/** Ausrüstungsgruppen aus EquipmentGroups.yaml. */
function equipmentKind(u: OptolithRow): EntryKind {
  const gr = Number(u.gr);
  if (gr === 1 || gr === 2 || gr === 3) return 'waffe';
  if (gr === 4) return 'ruestung';
  if (gr === 19) return 'magischer-gegenstand';
  if (gr === 20 || gr === 21 || gr === 22) return 'alchimie';
  return 'gegenstand';
}

/** Platzhalter wie „Eigene Sonderfertigkeit" (ID …_0) gehören nicht in die Bibliothek. */
function isPlaceholder(id: string): boolean {
  return /_0$/.test(id);
}

const byId = (rows: OptolithRow[] | undefined) => new Map((rows ?? []).map((r) => [String(r.id), r]));

function lookup(data: OptolithData, file: string, lang: 'de' | 'en'): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of data[file]?.[lang] ?? []) {
    if (typeof r.name === 'string') m.set(String(r.id), r.name);
  }
  return m;
}

/** Traditionen werden in Zaubern über numId referenziert; 1 steht für „allgemein". */
function traditionLookup(data: OptolithData, file: string): Map<string, string> {
  const names = lookup(data, file, 'de');
  const m = new Map<string, string>([['1', 'Allgemein']]);
  for (const u of data[file]?.univ ?? []) {
    const name = names.get(String(u.id));
    if (u.numId !== undefined && name) m.set(String(u.numId), name);
  }
  return m;
}

/** Suchlink, der direkt beim ersten Treffer im Ulisses-Regelwiki landet. */
export function regelwikiLink(name: string): string {
  return `https://duckduckgo.com/?q=${encodeURIComponent(`!ducky site:ulisses-regelwiki.de ${name}`)}`;
}

type Src = { id: string; firstPage?: number; lastPage?: number };
function firstSource(loc: OptolithRow | undefined): Src | undefined {
  const src = loc?.src as Src[] | { src?: Src[] } | undefined;
  if (Array.isArray(src)) return src[0];
  // Ausrüstung: Quellen stecken in versions[].src
  const versions = loc?.versions as { src?: Src[] }[] | { src?: Src[] } | undefined;
  if (Array.isArray(versions)) return versions.find((v) => v.src?.length)?.src?.[0];
  if (versions && Array.isArray(versions.src)) return versions.src[0];
  return undefined;
}

function withoutMeta(loc: OptolithRow | undefined): Record<string, unknown> {
  if (!loc) return {};
  const { id: _id, src: _src, ...rest } = loc;
  return rest;
}

/** Wandelt alle unterstützten Optolith-Dateien in Bibliothekseinträge um. */
export function optolithToEntries(data: OptolithData, now: string): LibraryEntry[] {
  const attrShort = new Map<string, string>();
  for (const a of data.Attributes?.de ?? []) attrShort.set(String(a.id), String(a.short ?? a.name));
  const books = lookup(data, 'Books', 'de');
  const properties = lookup(data, 'Properties', 'de');
  const aspects = lookup(data, 'Aspects', 'de');
  const magicTrad = traditionLookup(data, 'MagicalTraditions');
  const blessedTrad = traditionLookup(data, 'BlessedTraditions');
  const combatTech = lookup(data, 'CombatTechniques', 'de');
  const eqGroups = lookup(data, 'EquipmentGroups', 'de');

  const out: LibraryEntry[] = [];
  for (const f of OPTOLITH_FILES) {
    const file = data[f.file];
    if (!file) continue;
    const univ = byId(file.univ);
    const en = byId(file.en);
    for (const de of file.de) {
      const id = String(de.id);
      if (isPlaceholder(id)) continue;
      const u = univ.get(id) ?? ({ id } as OptolithRow);
      const enRow = en.get(id);
      const name = typeof de.name === 'string' ? de.name : typeof enRow?.name === 'string' ? enRow.name : id;
      const kind = typeof f.kind === 'function' ? f.kind(u) : f.kind;
      if (!kind) continue;

      const werte: Record<string, unknown> = { ...withoutMeta(u) };
      const checks = [u.check1, u.check2, u.check3].filter((c): c is string => typeof c === 'string');
      if (checks.length === 3) werte.probe = checks.map((c) => attrShort.get(c) ?? c);
      if (u.property !== undefined) werte.merkmal = properties.get(String(u.property)) ?? u.property;
      if (Array.isArray(u.aspects)) werte.aspekte = u.aspects.map((a) => aspects.get(String(a)) ?? a);
      if (Array.isArray(u.traditions)) {
        const trad = kind === 'liturgie' ? blessedTrad : magicTrad;
        werte.traditionen = u.traditions.map((t) => trad.get(String(t)) ?? t);
      }
      if (kind === 'waffe' || kind === 'ruestung' || kind === 'gegenstand' || kind === 'alchimie' || kind === 'magischer-gegenstand') {
        werte.gruppe = eqGroups.get(String(u.gr)) ?? u.gr;
        const special = u.special as Record<string, unknown> | undefined;
        if (special && typeof special.combatTechnique === 'string') {
          werte.special = { ...special, kampftechnik: combatTech.get(special.combatTechnique) ?? special.combatTechnique };
        }
      }

      const src = firstSource(de) ?? firstSource(enRow);
      const enName = typeof enRow?.name === 'string' ? enRow.name : undefined;
      const tags = [f.tag];
      if (enName && enName !== name) tags.push(enName);
      if (typeof werte.merkmal === 'string') tags.push(werte.merkmal);

      out.push({
        id: `dsa5:optolith:${id}`,
        system: 'dsa5',
        kind,
        name,
        origin: 'regeldaten',
        source: {
          title: src ? (books.get(src.id) ?? src.id) : 'Optolith',
          page: src?.firstPage !== undefined ? String(src.firstPage) + (src.lastPage ? `–${src.lastPage}` : '') : undefined,
          url: regelwikiLink(typeof de.nameInWiki === 'string' ? de.nameInWiki : name),
          license: 'Texte © Ulisses Spiele; Aufbereitung: Optolith-Mitwirkende',
        },
        tags,
        data: { optolithId: id, art: f.tag, werte, text: { de: withoutMeta(de), en: withoutMeta(enRow) } },
        rulings: [],
        rulesetVersion: OPTOLITH_VERSION,
        updatedAt: now,
      });
    }
  }
  return out;
}

/** Vergleichsform für Namen aus Werteblöcken: „Wuchtschlag II" → „wuchtschlag". */
export function normalisiereRegelname(name: string): string {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+(i{1,3}|iv|v|vi{0,3}|[1-9])\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}
