import { z } from 'zod';
import type { Rule, RuleIssue } from '../rules/engine';
import { Dsa5Kreatur } from '../systems/dsa5/kreatur';
import { SystemId } from './library';

/**
 * Abenteuer-Dokumente. Jedes liegt als eigenes Dokument im Abgleich
 * (Typ = DOC_TYPES, parentId = übergeordnetes Dokument), damit zwei Geräte
 * an verschiedenen Szenen arbeiten können, ohne sich zu stören.
 */

export const DOC_TYPES = {
  kampagne: 'kampagne',
  abenteuer: 'abenteuer',
  szene: 'szene',
  nsc: 'nsc',
  quest: 'quest',
  begegnung: 'begegnung',
  sitzung: 'sitzung',
  held: 'held',
} as const;

const id = z.string().min(1);

export const Kampagne = z.object({
  name: z.string().min(1),
  system: SystemId,
  beschreibung: z.string().default(''),
});
export type Kampagne = z.infer<typeof Kampagne>;

export const Kapitel = z.object({ id, name: z.string() });

export const SlEntscheid = z.object({
  ruleId: z.string(),
  targetId: z.string(),
  path: z.string().optional(),
  reason: z.string().min(1),
  author: z.string(),
  decidedAt: z.string(),
});

export const Abenteuer = z.object({
  name: z.string().min(1),
  system: SystemId,
  // Older releases assigned themeId automatically. Only an explicit override changes the account theme.
  themeId: z.string().optional(),
  themeOverride: z.enum(['aventurien', 'duester']).nullable().optional(),
  beschreibung: z.string().default(''),
  kapitel: z.array(Kapitel).default([]),
  /** Helden-Dokumente, die in diesem Abenteuer spielen. */
  heldIds: z.array(id).default([]),
  /** D&D: Stufen der Gruppe, falls keine Helden hinterlegt sind. */
  gruppenstufen: z.array(z.number().int().min(1).max(20)).default([]),
  /** SL-Entscheide zur Abenteuer-Prüfung. */
  entscheide: z.array(SlEntscheid).default([]),
});
export type Abenteuer = z.infer<typeof Abenteuer>;

/** Probe in einer Szene. DSA5: Talent mit Modifikator; D&D: Fertigkeit oder Rettungswurf mit SG. */
export const Dsa5Probe = z.object({
  id,
  system: z.literal('dsa5'),
  /** Bibliotheks-ID des Talents, z. B. dsa5:optolith:TAL_8. */
  talentId: z.string(),
  name: z.string(),
  probe: z.array(z.string()).length(3),
  anwendung: z.string().optional(),
  /** Erleichterung positiv, Erschwernis negativ; null = in der Quelle nicht angegeben. */
  mod: z.number().int().nullable(),
  url: z.string().optional(),
});
export const DndProbe = z.object({
  id,
  system: z.literal('dnd2024'),
  art: z.enum(['fertigkeit', 'rettungswurf', 'attribut']),
  key: z.string(),
  name: z.string(),
  attribut: z.string(),
  sg: z.number().int().nullable(),
  url: z.string().optional(),
});
export const Probe = z.discriminatedUnion('system', [Dsa5Probe, DndProbe]);
export type Probe = z.infer<typeof Probe>;

/** Verweis auf einen Beteiligten: NSC des Abenteuers oder Gegner aus der Bibliothek. */
export const Beteiligter = z.object({
  art: z.enum(['nsc', 'bibliothek']),
  ref: z.string(),
  name: z.string(),
  notiz: z.string().default(''),
});
export type Beteiligter = z.infer<typeof Beteiligter>;

export const Szene = z.object({
  titel: z.string().min(1),
  kapitelId: z.string().nullable().default(null),
  /** Reihenfolge innerhalb des Abenteuers. */
  nr: z.number().default(0),
  ort: z.string().default(''),
  vorlesetext: z.string().default(''),
  wasPassiert: z.string().default(''),
  proben: z.array(Probe).default([]),
  wennEsHaengt: z.string().default(''),
  geheim: z.string().default(''),
  beteiligte: z.array(Beteiligter).default([]),
  /** Szenen-IDs, zu denen diese Szene führen kann. */
  ausgaenge: z.array(id).default([]),
  /** Letzte Szene des Abenteuers: braucht keinen Ausgang. */
  ende: z.boolean().default(false),
  belohnung: z.string().default(''),
});
export type Szene = z.infer<typeof Szene>;

export const Nsc = z.object({
  name: z.string().min(1),
  rolle: z.string().default(''),
  beschreibung: z.string().default(''),
  geheim: z.string().default(''),
  /** Optional: Werte aus der Bibliothek. */
  libraryId: z.string().nullable().default(null),
});
export type Nsc = z.infer<typeof Nsc>;

export const Quest = z.object({
  titel: z.string().min(1),
  status: z.enum(['offen', 'aktiv', 'erledigt', 'gescheitert']).default('offen'),
  ziele: z.array(z.object({ id, text: z.string(), erledigt: z.boolean().default(false) })).default([]),
  hinweise: z.array(z.object({ id, text: z.string(), bekannt: z.boolean().default(false) })).default([]),
  belohnung: z.string().default(''),
});
export type Quest = z.infer<typeof Quest>;

export const Begegnung = z.object({
  name: z.string().min(1),
  szeneId: z.string().nullable().default(null),
  gegner: z.array(z.object({
    libraryId: z.string(), name: z.string(), anzahl: z.number().int().min(1).default(1),
    /** Nur für lokal angepasste Gegner. Das Bibliotheksoriginal bleibt unverändert. */
    werte: Dsa5Kreatur.optional(),
  })).default([]),
  taktik: z.string().default(''),
});
export type Begegnung = z.infer<typeof Begegnung>;

// ------------------------------------------------------------------ Kampf

export const Zustand = z.object({
  name: z.string(),
  stufe: z.number().int().optional(),
  /** Restdauer in Kampfrunden; fehlt = bis auf Weiteres. */
  runden: z.number().int().optional(),
});
export type Zustand = z.infer<typeof Zustand>;

export const Kaempfer = z.object({
  id,
  name: z.string(),
  seite: z.enum(['held', 'gegner', 'neutral']),
  /** Herkunft: Held-Dokument oder Bibliothekseintrag. */
  ref: z.string().nullable().default(null),
  ini: z.number().nullable(),
  /** Gleichstand: höherer Basiswert zuerst (DSA5 INI-Basis bzw. D&D Geschicklichkeit). */
  iniBasis: z.number().default(0),
  lp: z.number(),
  lpMax: z.number(),
  ap: z.number().nullable().default(null),
  apMax: z.number().nullable().default(null),
  rs: z.number().default(0),
  zustaende: z.array(Zustand).default([]),
  besiegt: z.boolean().default(false),
});
export type Kaempfer = z.infer<typeof Kaempfer>;

export const Kampf = z.object({
  /** Alte gespeicherte Kämpfe gelten weiterhin als laufend; neue starten ausdrücklich mit Initiative. */
  phase: z.enum(['initiative', 'laufend']).default('laufend'),
  runde: z.number().int().min(1).default(1),
  /** Index in der nach Initiative sortierten Liste. */
  amZug: z.number().int().min(0).default(0),
  kaempfer: z.array(Kaempfer).default([]),
  begegnungId: z.string().nullable().default(null),
});
export type Kampf = z.infer<typeof Kampf>;

export const Ereignis = z.object({
  zeit: z.string(),
  art: z.enum(['szene', 'probe', 'wurf', 'kampf-start', 'kampf-ende', 'schaden', 'notiz', 'entscheid', 'quest', 'belohnung', 'aufnahme']),
  text: z.string(),
  ref: z.string().optional(),
});
export type Ereignis = z.infer<typeof Ereignis>;

/** `sprecher`: anonyme Kennung aus der Sprechererkennung („S1“, „S2“ …) oder null. */
export const TranskriptSegment = z.object({ start: z.number(), ende: z.number(), text: z.string(), sprecher: z.string().nullable().default(null) });

/** Nach dem Spielabend vom SL zusammengestellt. */
export const Logbuch = z.object({
  zusammenfassung: z.string().default(''),
  belohnungen: z.string().default(''),
  offeneFaeden: z.array(z.object({ id, text: z.string(), erledigt: z.boolean().default(false) })).default([]),
  /** Lokal erzeugtes Transkript; die Audiodatei verlässt das Gerät nie. */
  transkript: z
    .object({
      sprache: z.string(),
      modell: z.string(),
      erstellt: z.string(),
      segmente: z.array(TranskriptSegment),
      /** Vom SL vergebene Namen je Sprecherkennung, z. B. { S2: 'Mira (Anna)' }. Stimmen bleiben anonym. */
      sprecher: z.record(z.string(), z.string()).default({}),
    })
    .nullable()
    .default(null),
  abgeschlossen: z.boolean().default(false),
});
export type Logbuch = z.infer<typeof Logbuch>;

/** Ein Spielabend. Während des Spiels merkt sich die App nur still die Ereignisse. */
export const Sitzung = z.object({
  titel: z.string().default(''),
  start: z.string(),
  ende: z.string().nullable().default(null),
  aktuelleSzeneId: z.string().nullable().default(null),
  besuchteSzenen: z.array(z.string()).default([]),
  kampf: Kampf.nullable().default(null),
  /** Aktuelle Ressourcen bleiben auch zwischen Begegnungen und Spielabenden erhalten. ref = Held-Dokument. */
  heldenZustaende: z.array(Kaempfer).default([]),
  /** Vollständiger Endstand beendeter Kämpfe, nicht nur deren Logtext. */
  kampfChronik: z.array(z.object({ ende: z.string(), kampf: Kampf })).default([]),
  ereignisse: z.array(Ereignis).default([]),
  logbuch: Logbuch.default({ zusammenfassung: '', belohnungen: '', offeneFaeden: [], transkript: null, abgeschlossen: false }),
});
export type Sitzung = z.infer<typeof Sitzung>;

/** Kämpfer nach Initiative: höchste zuerst; ohne INI ans Ende; Gleichstand nach Basis, dann Name. */
export function nachInitiative(k: readonly Kaempfer[]): Kaempfer[] {
  return [...k].sort((a, b) => {
    if (a.ini === null && b.ini !== null) return 1;
    if (b.ini === null && a.ini !== null) return -1;
    if (a.ini !== b.ini) return (b.ini ?? 0) - (a.ini ?? 0);
    if (a.iniBasis !== b.iniBasis) return b.iniBasis - a.iniBasis;
    return a.name.localeCompare(b.name);
  });
}

/** Die erste Runde beginnt erst, nachdem der SL die Initiative übernommen hat. */
export function initiativeAbschliessen(kampf: Kampf): Kampf {
  const first = nachInitiative(kampf.kaempfer).findIndex((k) => !k.besiegt);
  return { ...kampf, phase: 'laufend', amZug: Math.max(0, first) };
}

/** In der Vorbereitung wird nur sortiert; im laufenden Kampf bleibt derselbe Kämpfer am Zug. */
export function initiativeSetzen(kampf: Kampf, id: string, ini: number | null): Kampf {
  const vorher = nachInitiative(kampf.kaempfer)[kampf.amZug]?.id;
  const kaempfer = kampf.kaempfer.map((k) => k.id === id ? { ...k, ini } : k);
  const idx = kampf.phase === 'initiative' ? 0 : nachInitiative(kaempfer).findIndex((k) => k.id === vorher);
  return { ...kampf, kaempfer, amZug: Math.max(0, idx) };
}

/** Den aktiven Kämpfer entfernen heißt zum nächsten lebenden Kämpfer weitergehen, ggf. in die nächste Runde. */
export function kaempferEntfernen(kampf: Kampf, id: string): Kampf {
  const vorher = nachInitiative(kampf.kaempfer)[kampf.amZug]?.id;
  const verbleibend = kampf.kaempfer.filter((k) => k.id !== id);
  if (kampf.phase === 'initiative' || !verbleibend.some((k) => !k.besiegt)) {
    return { ...kampf, kaempfer: verbleibend, amZug: 0 };
  }
  const next = vorher === id ? naechsterZug(kampf) : kampf;
  const aktiv = nachInitiative(next.kaempfer)[next.amZug]?.id;
  const kaempfer = next.kaempfer.filter((k) => k.id !== id);
  return { ...next, kaempfer, amZug: Math.max(0, nachInitiative(kaempfer).findIndex((k) => k.id === aktiv)) };
}

/** Eine Heldenkopie am Tisch ist eine eigene Figur und darf nicht den Stammsatz des Originals überschreiben. */
export function kaempferKopieren(k: Kaempfer, id: string, name: string): Kaempfer {
  return { ...k, id, name, ref: k.seite === 'held' ? null : k.ref, ini: null, lp: k.lpMax, ap: k.apMax, zustaende: [], besiegt: false };
}

/** Auch entfernte Helden behalten den letzten bekannten Ressourcenstand. */
export function heldenZustaendeSichern(sitzung: Sitzung): Kaempfer[] {
  const gespeicherte = new Map((sitzung.heldenZustaende ?? []).filter((k) => k.ref).map((k) => [k.ref!, k]));
  for (const k of sitzung.kampf?.kaempfer ?? []) {
    if (k.seite === 'held' && k.ref) gespeicherte.set(k.ref, k);
  }
  return [...gespeicherte.values()];
}

/** Ressourcen werden vor und nach Änderungen gesichert, damit auch Entfernen keinen Stand verwirft. */
export function kampfAendern(sitzung: Sitzung, change: (kampf: Kampf) => Kampf): Sitzung {
  if (!sitzung.kampf) return sitzung;
  const next = { ...sitzung, heldenZustaende: heldenZustaendeSichern(sitzung), kampf: change(sitzung.kampf) };
  return { ...next, heldenZustaende: heldenZustaendeSichern(next) };
}

export function kampfAbschliessen(sitzung: Sitzung, ende: string): Sitzung {
  if (!sitzung.kampf) return sitzung;
  return {
    ...sitzung,
    heldenZustaende: heldenZustaendeSichern(sitzung),
    kampfChronik: [...(sitzung.kampfChronik ?? []), { ende, kampf: sitzung.kampf }],
    kampf: null,
  };
}

/** Stammdaten dürfen sich ändern; aktuelle Ressourcen und Zustände werden dabei nicht aufgefüllt. */
export function kaempferMitZustand(basis: Kaempfer, stand: Kaempfer | undefined): Kaempfer {
  if (!stand) return basis;
  return {
    ...basis,
    lp: Math.max(-basis.lpMax, Math.min(basis.lpMax, stand.lp)),
    ap: basis.apMax === null ? null : Math.max(0, Math.min(basis.apMax, stand.ap ?? basis.apMax)),
    zustaende: stand.zustaende.map((z) => ({ ...z })),
    besiegt: stand.besiegt || stand.lp <= 0,
  };
}

/** Nächster Zug. Überspringt Besiegte; am Ende der Liste beginnt eine neue Runde und Zustandsdauern laufen ab. */
export function naechsterZug(kampf: Kampf): Kampf {
  if (kampf.phase === 'initiative') return initiativeAbschliessen(kampf);
  const order = nachInitiative(kampf.kaempfer);
  const aktive = order.filter((k) => !k.besiegt);
  if (aktive.length === 0) return kampf;
  let i = kampf.amZug;
  let runde = kampf.runde;
  let kaempfer = kampf.kaempfer;
  for (let n = 0; n < order.length; n++) {
    i++;
    if (i >= order.length) {
      i = 0;
      runde++;
      kaempfer = kaempfer.map((k) => ({
        ...k,
        zustaende: k.zustaende
          .map((z) => (z.runden === undefined ? z : { ...z, runden: z.runden - 1 }))
          .filter((z) => z.runden === undefined || z.runden > 0),
      }));
    }
    if (!order[i]!.besiegt) break;
  }
  return { ...kampf, runde, amZug: i, kaempfer };
}

/** Schaden anwenden. DSA5: TP minus RS ergibt SP; D&D: Schaden direkt. LeP/TP fallen nicht unter -lpMax. */
export function schadenAnwenden(k: Kaempfer, system: SystemId, wert: number, ignoriereRs = false): { kaempfer: Kaempfer; abzug: number } {
  const abzug = system === 'dsa5' && !ignoriereRs ? Math.max(0, wert - k.rs) : Math.max(0, wert);
  const untergrenze = system === 'dsa5' ? -k.lpMax : 0;
  const lp = Math.max(untergrenze, k.lp - abzug);
  return { kaempfer: { ...k, lp, besiegt: system === 'dsa5' ? lp <= 0 : lp === 0 }, abzug };
}

export function heilen(k: Kaempfer, wert: number): Kaempfer {
  const lp = Math.min(k.lpMax, k.lp + Math.max(0, wert));
  return { ...k, lp, besiegt: lp <= 0 ? k.besiegt : false };
}

// ------------------------------------------------------------------ Abenteuer-Prüfung

export interface AbenteuerPaket {
  abenteuer: Abenteuer;
  szenen: { id: string; data: Szene }[];
  nscs: { id: string; data: Nsc }[];
  quests: { id: string; data: Quest }[];
  begegnungen: { id: string; data: Begegnung }[];
}
export interface AbenteuerKontext {
  /** Bibliothekseinträge, auf die verwiesen wird: hat eine Quelle? existiert er? */
  bibliothek: ReadonlyMap<string, { name: string; hatQuelle: boolean }>;
}

const hinweis = (ruleId: string, messageKey: string, path: string, params: RuleIssue['params'], severity: RuleIssue['severity'] = 'warnung'): RuleIssue => ({
  ruleId,
  severity,
  messageKey,
  params,
  path,
});

export const abenteuerRules: Rule<AbenteuerPaket, AbenteuerKontext>[] = [
  {
    id: 'abenteuer.szeneOhneAusgang',
    description: 'Jede Szene außer der letzten führt zu mindestens einer weiteren Szene.',
    check(p) {
      return p.szenen
        .filter((s) => !s.data.ende && s.data.ausgaenge.length === 0)
        .map((s) => hinweis('abenteuer.szeneOhneAusgang', 'abenteuer.szeneOhneAusgang', `szene.${s.id}`, { name: s.data.titel }, 'hinweis'));
    },
  },
  {
    id: 'abenteuer.toterLink',
    description: 'Ausgänge, NSC-Verweise und Begegnungen zeigen auf vorhandene Dokumente.',
    check(p, ctx) {
      const szenen = new Set(p.szenen.map((s) => s.id));
      const nscs = new Set(p.nscs.map((n) => n.id));
      const out: RuleIssue[] = [];
      for (const s of p.szenen) {
        for (const a of s.data.ausgaenge) {
          if (!szenen.has(a)) out.push(hinweis('abenteuer.toterLink', 'abenteuer.ausgangFehlt', `szene.${s.id}.ausgang.${a}`, { name: s.data.titel }));
        }
        for (const b of s.data.beteiligte) {
          const fehlt = b.art === 'nsc' ? !nscs.has(b.ref) : !ctx.data.bibliothek.has(b.ref);
          if (fehlt) out.push(hinweis('abenteuer.toterLink', 'abenteuer.beteiligterFehlt', `szene.${s.id}.beteiligt.${b.ref}`, { name: s.data.titel, wer: b.name }));
        }
      }
      for (const b of p.begegnungen) {
        if (b.data.szeneId && !szenen.has(b.data.szeneId)) {
          out.push(hinweis('abenteuer.toterLink', 'abenteuer.begegnungSzeneFehlt', `begegnung.${b.id}`, { name: b.data.name }));
        }
        for (const g of b.data.gegner) {
          if (!ctx.data.bibliothek.has(g.libraryId)) {
            out.push(hinweis('abenteuer.toterLink', 'abenteuer.gegnerFehlt', `begegnung.${b.id}.${g.libraryId}`, { name: b.data.name, wer: g.name }));
          }
        }
      }
      return out;
    },
  },
  {
    id: 'abenteuer.gegnerOhneQuelle',
    description: 'Gegner brauchen eine Quelle (Buch, Seite oder Webseite), damit Werte nachprüfbar sind.',
    check(p, ctx) {
      const out: RuleIssue[] = [];
      const gesehen = new Set<string>();
      for (const b of p.begegnungen) {
        for (const g of b.data.gegner) {
          const e = ctx.data.bibliothek.get(g.libraryId);
          if (e && !e.hatQuelle && !gesehen.has(g.libraryId)) {
            gesehen.add(g.libraryId);
            out.push(hinweis('abenteuer.gegnerOhneQuelle', 'abenteuer.gegnerOhneQuelle', `gegner.${g.libraryId}`, { wer: e.name }));
          }
        }
      }
      return out;
    },
  },
  {
    id: 'abenteuer.probeOhneWert',
    description: 'Jede Probe braucht einen Modifikator (DSA5) bzw. einen SG (D&D).',
    check(p) {
      const out: RuleIssue[] = [];
      for (const s of p.szenen) {
        for (const pr of s.data.proben) {
          const fehlt = pr.system === 'dsa5' ? pr.mod === null : pr.sg === null;
          if (fehlt) {
            out.push(
              hinweis('abenteuer.probeOhneWert', pr.system === 'dsa5' ? 'abenteuer.probeOhneMod' : 'abenteuer.probeOhneSg', `szene.${s.id}.probe.${pr.id}`, {
                name: s.data.titel,
                probe: pr.name,
              }),
            );
          }
        }
      }
      return out;
    },
  },
  {
    id: 'abenteuer.questOhneZiel',
    description: 'Eine Quest hat mindestens ein Ziel.',
    check(p) {
      return p.quests
        .filter((q) => q.data.ziele.length === 0)
        .map((q) => hinweis('abenteuer.questOhneZiel', 'abenteuer.questOhneZiel', `quest.${q.id}`, { name: q.data.titel }, 'hinweis'));
    },
  },
];

// ------------------------------------------------------------------ D&D-Fertigkeiten

/** Fertigkeiten nach Regeln 2024 (SRD 5.2.1, „Skills") mit zugehörigem Attribut. */
export const DND_SKILLS: { key: string; de: string; en: string; ability: string }[] = [
  { key: 'acrobatics', de: 'Akrobatik', en: 'Acrobatics', ability: 'dex' },
  { key: 'animal-handling', de: 'Mit Tieren umgehen', en: 'Animal Handling', ability: 'wis' },
  { key: 'arcana', de: 'Arkane Kunde', en: 'Arcana', ability: 'int' },
  { key: 'athletics', de: 'Athletik', en: 'Athletics', ability: 'str' },
  { key: 'deception', de: 'Täuschen', en: 'Deception', ability: 'cha' },
  { key: 'history', de: 'Geschichte', en: 'History', ability: 'int' },
  { key: 'insight', de: 'Motiv erkennen', en: 'Insight', ability: 'wis' },
  { key: 'intimidation', de: 'Einschüchtern', en: 'Intimidation', ability: 'cha' },
  { key: 'investigation', de: 'Nachforschungen', en: 'Investigation', ability: 'int' },
  { key: 'medicine', de: 'Heilkunde', en: 'Medicine', ability: 'wis' },
  { key: 'nature', de: 'Naturkunde', en: 'Nature', ability: 'int' },
  { key: 'perception', de: 'Wahrnehmung', en: 'Perception', ability: 'wis' },
  { key: 'performance', de: 'Auftreten', en: 'Performance', ability: 'cha' },
  { key: 'persuasion', de: 'Überzeugen', en: 'Persuasion', ability: 'cha' },
  { key: 'religion', de: 'Religion', en: 'Religion', ability: 'int' },
  { key: 'sleight-of-hand', de: 'Fingerfertigkeit', en: 'Sleight of Hand', ability: 'dex' },
  { key: 'stealth', de: 'Heimlichkeit', en: 'Stealth', ability: 'dex' },
  { key: 'survival', de: 'Überlebenskunst', en: 'Survival', ability: 'wis' },
];
export const DND_ABILITY_NAMES: Record<string, { de: string; en: string; kurz: string }> = {
  str: { de: 'Stärke', en: 'Strength', kurz: 'STR' },
  dex: { de: 'Geschicklichkeit', en: 'Dexterity', kurz: 'DEX' },
  con: { de: 'Konstitution', en: 'Constitution', kurz: 'CON' },
  int: { de: 'Intelligenz', en: 'Intelligence', kurz: 'INT' },
  wis: { de: 'Weisheit', en: 'Wisdom', kurz: 'WIS' },
  cha: { de: 'Charisma', en: 'Charisma', kurz: 'CHA' },
};
/** Typische SG nach SRD 5.2.1 („Difficulty Class"). */
export const DND_SG = [
  { sg: 5, de: 'sehr leicht', en: 'very easy' },
  { sg: 10, de: 'leicht', en: 'easy' },
  { sg: 15, de: 'mittel', en: 'medium' },
  { sg: 20, de: 'schwer', en: 'hard' },
  { sg: 25, de: 'sehr schwer', en: 'very hard' },
  { sg: 30, de: 'fast unmöglich', en: 'nearly impossible' },
];
