import { z } from 'zod';
import { abilityModifier, proficiencyBonus } from './rules';

/**
 * D&D-2024-Held, wie ihn der SL am Tisch braucht: Werte für Proben, Initiative und Kampf.
 * Quelle: Formular in der App oder Import aus D&D Beyond.
 */

export const DND_ATTRIBUTE = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type DndAttribut = (typeof DND_ATTRIBUTE)[number];

/** Fertigkeit → Attribut (SRD 5.2.1). */
export const DND_FERTIGKEIT_ATTRIBUT: Record<string, DndAttribut> = {
  acrobatics: 'dex', 'animal-handling': 'wis', arcana: 'int', athletics: 'str', deception: 'cha', history: 'int',
  insight: 'wis', intimidation: 'cha', investigation: 'int', medicine: 'wis', nature: 'int', perception: 'wis',
  performance: 'cha', persuasion: 'cha', religion: 'int', 'sleight-of-hand': 'dex', stealth: 'dex', survival: 'wis',
};

const Wert = z.number().int().min(1).max(30);

export const DndHeld = z.object({
  name: z.string().min(1),
  spieler: z.string().default(''),
  spezies: z.string().default(''),
  hintergrund: z.string().default(''),
  klassen: z.array(z.object({ name: z.string(), stufe: z.number().int().min(1).max(20), unterklasse: z.string().default('') })).default([]),
  attribute: z.object({ str: Wert, dex: Wert, con: Wert, int: Wert, wis: Wert, cha: Wert }),
  tpMax: z.number().int().min(1),
  rk: z.number().int().min(0),
  /** Abweichender Initiativebonus (z. B. durch Talente); null = GES-Modifikator. */
  initiativeBonus: z.number().int().nullable().default(null),
  bewegung: z.number().int().min(0).default(30),
  rettungswuerfe: z.array(z.enum(DND_ATTRIBUTE)).default([]),
  fertigkeiten: z.array(z.object({ key: z.string(), stufe: z.enum(['geuebt', 'experte']) })).default([]),
  notizen: z.string().default(''),
  quelle: z.enum(['formular', 'dndbeyond']).default('formular'),
  dndbeyondId: z.string().optional(),
});
export type DndHeld = z.infer<typeof DndHeld>;

export function neuerDndHeld(name: string): DndHeld {
  return DndHeld.parse({ name, klassen: [{ name: '', stufe: 1 }], attribute: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, tpMax: 8, rk: 10 });
}

export function gesamtStufe(h: DndHeld): number {
  return Math.min(20, Math.max(1, h.klassen.reduce((s, k) => s + k.stufe, 0)));
}

export function uebungsbonus(h: DndHeld): number {
  return proficiencyBonus(gesamtStufe(h));
}

export function rettungswurfBonus(h: DndHeld, a: DndAttribut): number {
  return abilityModifier(h.attribute[a]) + (h.rettungswuerfe.includes(a) ? uebungsbonus(h) : 0);
}

export function fertigkeitsBonus(h: DndHeld, key: string): number {
  const a = DND_FERTIGKEIT_ATTRIBUT[key];
  if (!a) throw new Error(`Unbekannte Fertigkeit: ${key}`);
  const f = h.fertigkeiten.find((x) => x.key === key);
  const faktor = f?.stufe === 'experte' ? 2 : f ? 1 : 0;
  return abilityModifier(h.attribute[a]) + faktor * uebungsbonus(h);
}

export function initiative(h: DndHeld): number {
  return h.initiativeBonus ?? abilityModifier(h.attribute.dex);
}

export function passiveWahrnehmung(h: DndHeld): number {
  return 10 + fertigkeitsBonus(h, 'perception');
}

/** Hinweise wie bei Optolith: der SL sieht sie, entscheidet aber selbst. */
export function dndHeldHinweise(h: DndHeld): { feld: string; text: { de: string; en: string } }[] {
  const out: { feld: string; text: { de: string; en: string } }[] = [];
  for (const a of DND_ATTRIBUTE) {
    if (h.attribute[a] > 20) out.push({ feld: a, text: { de: `${a.toUpperCase()} über 20 geht nur mit besonderen Effekten (z. B. magische Gegenstände).`, en: `${a.toUpperCase()} above 20 requires special effects (e.g. magic items).` } });
  }
  const summe = h.klassen.reduce((s, k) => s + k.stufe, 0);
  if (summe > 20) out.push({ feld: 'klassen', text: { de: `Stufen zusammen ${summe}: höchstens 20.`, en: `Total level ${summe}: at most 20.` } });
  if (h.klassen.length === 0) out.push({ feld: 'klassen', text: { de: 'Keine Klasse eingetragen.', en: 'No class entered.' } });
  if (h.rettungswuerfe.length > 2 && h.klassen.length === 1) out.push({ feld: 'rettungswuerfe', text: { de: 'Eine Klasse gibt Übung in genau zwei Rettungswürfen.', en: 'A single class grants proficiency in exactly two saving throws.' } });
  if (h.tpMax < gesamtStufe(h)) out.push({ feld: 'tpMax', text: { de: 'Weniger Trefferpunkte als Stufen ist ungewöhnlich.', en: 'Fewer hit points than levels is unusual.' } });
  return out;
}
