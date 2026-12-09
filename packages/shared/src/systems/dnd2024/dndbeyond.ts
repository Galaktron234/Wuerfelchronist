import { DND_ATTRIBUTE, DND_FERTIGKEIT_ATTRIBUT, DndHeld, gesamtStufe, type DndAttribut } from './held';
import { abilityModifier, proficiencyBonus } from './rules';

/**
 * Umwandlung eines D&D-Beyond-Charakters (inoffizielle JSON-Schnittstelle
 * character-service.dndbeyond.com/character/v5/character/<id>) in einen DndHeld.
 * Die Schnittstelle ist nicht dokumentiert; alles wird defensiv gelesen.
 */

interface DdbModifier {
  type?: string;
  subType?: string;
  value?: number | null;
  statId?: number | null;
  componentId?: number | null;
  isGranted?: boolean;
}
interface DdbItem {
  equipped?: boolean;
  definition?: { id?: number; name?: string; armorClass?: number | null; armorTypeId?: number | null; grantedModifiers?: DdbModifier[] };
}
interface DdbCharacter {
  id?: number;
  name?: string;
  stats?: { id: number; value: number | null }[];
  bonusStats?: { id: number; value: number | null }[];
  overrideStats?: { id: number; value: number | null }[];
  baseHitPoints?: number;
  bonusHitPoints?: number | null;
  overrideHitPoints?: number | null;
  race?: { fullName?: string; baseName?: string; weightSpeeds?: { normal?: { walk?: number } } } | null;
  background?: { definition?: { name?: string } | null; customBackground?: { name?: string } | null } | null;
  classes?: { level?: number; definition?: { name?: string }; subclassDefinition?: { name?: string } | null }[];
  modifiers?: Record<string, DdbModifier[] | undefined>;
  inventory?: DdbItem[];
  username?: string;
  notes?: { personalPossessions?: string | null; otherNotes?: string | null } | null;
}

const STAT_ID: Record<number, DndAttribut> = { 1: 'str', 2: 'dex', 3: 'con', 4: 'int', 5: 'wis', 6: 'cha' };
const SCORE_NAME: Record<DndAttribut, string> = { str: 'strength', dex: 'dexterity', con: 'constitution', int: 'intelligence', wis: 'wisdom', cha: 'charisma' };

export class DndBeyondFehler extends Error {}

/** Charakter-ID aus Link oder Zahl. */
export function dndBeyondId(eingabe: string): string | null {
  const m = eingabe.trim().match(/(?:characters\/|character\/)?(\d{4,})/);
  return m ? m[1]! : null;
}

export function dndBeyondApiUrl(id: string): string {
  return `https://character-service.dndbeyond.com/character/v5/character/${id}`;
}

export interface DndBeyondErgebnis {
  held: DndHeld;
  /** Werte, die geschätzt wurden und mit D&D Beyond verglichen werden sollten. */
  pruefen: ('rk' | 'tp')[];
}

export function dndBeyondZuHeld(roh: unknown): DndBeyondErgebnis {
  const wrapper = roh as { data?: DdbCharacter; success?: boolean; message?: string };
  const c: DdbCharacter | undefined = wrapper && typeof wrapper === 'object' && 'data' in wrapper ? wrapper.data : (roh as DdbCharacter);
  if (!c || typeof c !== 'object' || !Array.isArray(c.stats) || !c.name) throw new DndBeyondFehler('kein-charakter');

  const alleMods: DdbModifier[] = Object.entries(c.modifiers ?? {})
    .filter(([gruppe]) => gruppe !== 'item')
    .flatMap(([, list]) => list ?? []);
  // Gegenstände wirken nur, wenn sie ausgerüstet sind.
  const ausgeruestet = (c.inventory ?? []).filter((i) => i.equipped);
  const ausgeruesteteIds = new Set(ausgeruestet.map((i) => i.definition?.id).filter((x): x is number => typeof x === 'number'));
  const itemMods = (c.modifiers?.item ?? []).filter((m) => m.componentId != null && ausgeruesteteIds.has(m.componentId));
  const mods = [...alleMods, ...itemMods];
  const summe = (type: string, subType: string) => mods.filter((m) => m.type === type && m.subType === subType).reduce((s, m) => s + (m.value ?? 0), 0);
  const hat = (type: string, subType: string) => mods.some((m) => m.type === type && m.subType === subType);

  const wert = (list: DdbCharacter['stats'], id: number) => list?.find((s) => s.id === id)?.value ?? null;
  const attribute = {} as Record<DndAttribut, number>;
  for (const [idStr, a] of Object.entries(STAT_ID)) {
    const id = Number(idStr);
    const ueber = wert(c.overrideStats, id);
    let v = (wert(c.stats, id) ?? 10) + (wert(c.bonusStats, id) ?? 0) + summe('bonus', `${SCORE_NAME[a]}-score`);
    const setzen = mods.filter((m) => m.type === 'set' && m.subType === `${SCORE_NAME[a]}-score`).map((m) => m.value ?? 0);
    if (setzen.length) v = Math.max(v, ...setzen);
    attribute[a] = Math.max(1, Math.min(30, ueber ?? v));
  }

  const klassen = (c.classes ?? []).map((k) => ({ name: k.definition?.name ?? '?', stufe: Math.max(1, Math.min(20, k.level ?? 1)), unterklasse: k.subclassDefinition?.name ?? '' }));
  const stufe = Math.max(1, Math.min(20, klassen.reduce((s, k) => s + k.stufe, 0) || 1));
  const mod = (a: DndAttribut) => abilityModifier(attribute[a]);

  const pruefen: DndBeyondErgebnis['pruefen'] = [];
  const tp = c.overrideHitPoints ?? Math.max(1, (c.baseHitPoints ?? 0) + mod('con') * stufe + (c.bonusHitPoints ?? 0) + summe('bonus', 'hit-points-per-level') * stufe);
  if (c.overrideHitPoints == null && c.baseHitPoints == null) pruefen.push('tp');

  // Rüstungsklasse: Rüstung + Schild oder ungerüstet (ggf. mit Klassenmerkmal), plus Boni.
  const ruestung = ausgeruestet.find((i) => [1, 2, 3].includes(i.definition?.armorTypeId ?? 0));
  const schild = ausgeruestet.find((i) => i.definition?.armorTypeId === 4);
  let rk: number;
  if (ruestung) {
    const basis = ruestung.definition?.armorClass ?? 10;
    const typ = ruestung.definition?.armorTypeId;
    rk = basis + (typ === 1 ? mod('dex') : typ === 2 ? Math.min(2, mod('dex')) : 0);
  } else {
    const ungeruestet = mods.filter((m) => m.type === 'set' && m.subType === 'unarmored-armor-class');
    const zusatz = ungeruestet.length ? Math.max(...ungeruestet.map((m) => (m.statId && STAT_ID[m.statId] ? mod(STAT_ID[m.statId]!) : 0) + (m.value ?? 0))) : 0;
    rk = 10 + mod('dex') + zusatz;
  }
  if (schild) rk += schild.definition?.armorClass ?? 2;
  rk += summe('bonus', 'armor-class');
  if (ausgeruestet.some((i) => (i.definition?.armorTypeId ?? 0) > 0) || mods.some((m) => m.subType === 'armor-class' || m.subType === 'unarmored-armor-class')) pruefen.push('rk');

  const rettungswuerfe = DND_ATTRIBUTE.filter((a) => hat('proficiency', `${SCORE_NAME[a]}-saving-throws`));
  const fertigkeiten = Object.keys(DND_FERTIGKEIT_ATTRIBUT).flatMap((key): { key: string; stufe: 'geuebt' | 'experte' }[] =>
    hat('expertise', key) ? [{ key, stufe: 'experte' }] : hat('proficiency', key) ? [{ key, stufe: 'geuebt' }] : [],
  );
  const iniZusatz = summe('bonus', 'initiative');
  const held = DndHeld.parse({
    name: c.name,
    spieler: c.username ?? '',
    spezies: c.race?.fullName ?? c.race?.baseName ?? '',
    hintergrund: c.background?.definition?.name ?? c.background?.customBackground?.name ?? '',
    klassen: klassen.length ? klassen : [{ name: '?', stufe: 1 }],
    attribute,
    tpMax: tp,
    rk,
    initiativeBonus: iniZusatz ? mod('dex') + iniZusatz : null,
    bewegung: c.race?.weightSpeeds?.normal?.walk ?? 30,
    rettungswuerfe,
    fertigkeiten,
    notizen: '',
    quelle: 'dndbeyond',
    dndbeyondId: c.id != null ? String(c.id) : undefined,
  });
  // Plausibel? Übungsbonus muss zur Stufe passen (nur zur Sicherheit, wirft bei Unsinn).
  proficiencyBonus(gesamtStufe(held));
  return { held, pruefen };
}
