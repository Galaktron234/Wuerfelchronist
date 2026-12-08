import type { Rule, RuleIssue } from '../../rules/engine';
import { DSA5_EIGENSCHAFTEN, REGELWIKI, type Eigenschaft } from './probe';
import type { OptolithData, OptolithRow } from './optolith';

/**
 * Helden aus Optolith (Export-Datei .json, Client 1.5.x).
 * Die IDs werden mit den statischen Optolith-Daten in Namen und Werte aufgelöst,
 * abgeleitete Werte nach dem DSA5-Regelwerk berechnet.
 */

export const EIGENSCHAFT_IDS = ['ATTR_1', 'ATTR_2', 'ATTR_3', 'ATTR_4', 'ATTR_5', 'ATTR_6', 'ATTR_7', 'ATTR_8'] as const;
const EIGENSCHAFT_KURZ = DSA5_EIGENSCHAFTEN;

export interface OptolithHeldExport {
  clientVersion?: string;
  id: string;
  phase?: number;
  locale?: string;
  name: string;
  avatar?: string;
  ap?: { total?: number };
  el?: string;
  r?: string;
  rv?: string;
  c?: string;
  p?: string;
  pv?: string;
  sex?: string;
  pers?: Record<string, unknown>;
  attr?: {
    values?: { id: string; value: number }[];
    attributeAdjustmentSelected?: string;
    ae?: number;
    kp?: number;
    lp?: number;
    permanentAE?: { lost?: number; redeemed?: number };
    permanentKP?: { lost?: number; redeemed?: number };
    permanentLP?: { lost?: number };
  };
  activatable?: Record<string, { sid?: string | number; sid2?: string | number; tier?: number }[]>;
  talents?: Record<string, number>;
  ct?: Record<string, number>;
  spells?: Record<string, number>;
  cantrips?: string[];
  liturgies?: Record<string, number>;
  blessings?: string[];
  belongings?: {
    items?: Record<string, Record<string, unknown>>;
    purse?: { d?: string; s?: string; h?: string; k?: string };
  };
}

export interface HeldFertigkeit {
  id: string;
  name: string;
  gruppe?: string;
  fw: number;
  probe: Eigenschaft[];
  /** Höchstwert durch „Herausragende Fertigkeit" erhöht. */
  herausragend?: number;
}
export interface HeldKampftechnik {
  id: string;
  name: string;
  ktw: number;
  fernkampf: boolean;
  leiteigenschaften: Eigenschaft[];
  at: number | null;
  pa: number | null;
  fk: number | null;
  herausragend?: number;
}
export interface HeldAktivierbar {
  id: string;
  name: string;
  stufe?: number;
  auswahl?: string;
}
export interface HeldGegenstand {
  name: string;
  anzahl: number;
  gewicht?: number;
  waffe?: { kampftechnik?: string; tp?: string; at?: number; pa?: number; reichweite?: number };
  ruestung?: { rs?: number; be?: number };
}

export interface Dsa5Held {
  quelle: 'optolith';
  optolithVersion?: string;
  optolithId: string;
  /** 2 = Heldenerschaffung, 3 = Steigerung nach der Erschaffung. */
  phase: number;
  name: string;
  avatar?: string;
  geschlecht?: string;
  spezies?: string;
  variante?: string;
  kultur?: string;
  profession?: string;
  erfahrungsgrad?: {
    id: string;
    name: string;
    ap: number;
    maxEigenschaft: number;
    maxFertigkeit: number;
    maxKampftechnik: number;
    maxEigenschaftSumme: number;
    maxZauber: number;
  };
  apGesamt: number;
  eigenschaften: Record<Eigenschaft, number>;
  /** Eigenschaft mit Speziesmodifikator (z. B. Menschen +1 auf eine Wahl). */
  speziesModifikator: Partial<Record<Eigenschaft, number>>;
  abgeleitet: {
    lep: number;
    asp: number | null;
    kap: number | null;
    sk: number;
    zk: number;
    aw: number;
    ini: number;
    gs: number;
    schip: number;
  };
  traditionMagie?: { name: string; leiteigenschaft?: Eigenschaft };
  traditionGeweiht?: { name: string; leiteigenschaft?: Eigenschaft };
  talente: HeldFertigkeit[];
  kampftechniken: HeldKampftechnik[];
  vorteile: HeldAktivierbar[];
  nachteile: HeldAktivierbar[];
  sonderfertigkeiten: HeldAktivierbar[];
  zauber: HeldFertigkeit[];
  zaubertricks: string[];
  liturgien: HeldFertigkeit[];
  segnungen: string[];
  ausruestung: HeldGegenstand[];
  geld: { dukaten: number; silber: number; heller: number; kreuzer: number };
  persoenlich: Record<string, string>;
}

type Lang = 'de' | 'en';

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
export const roemisch = (n: number) => ROMAN[n] ?? String(n);

function index(data: OptolithData, file: string, lang: Lang) {
  const loc = new Map((data[file]?.[lang] ?? []).map((r) => [String(r.id), r]));
  const fallback = new Map((data[file]?.de ?? []).map((r) => [String(r.id), r]));
  const univ = new Map((data[file]?.univ ?? []).map((r) => [String(r.id), r]));
  return {
    loc: (id: string) => loc.get(id) ?? fallback.get(id),
    univ: (id: string) => univ.get(id),
    name: (id: string | undefined, sex?: string): string | undefined => {
      if (!id) return undefined;
      const n = (loc.get(id) ?? fallback.get(id))?.name;
      if (typeof n === 'string') return n;
      if (n && typeof n === 'object') {
        const g = n as { m?: string; f?: string };
        return (sex === 'f' ? g.f : g.m) ?? g.m ?? g.f;
      }
      return undefined;
    },
  };
}

const kurz = (attrId: unknown): Eigenschaft | undefined => {
  const i = EIGENSCHAFT_IDS.indexOf(attrId as (typeof EIGENSCHAFT_IDS)[number]);
  return i >= 0 ? EIGENSCHAFT_KURZ[i] : undefined;
};
const probeVon = (u: OptolithRow | undefined): Eigenschaft[] =>
  u ? [u.check1, u.check2, u.check3].map(kurz).filter((x): x is Eigenschaft => x !== undefined) : [];

/** DSA5 rundet abgeleitete Werte kaufmännisch. */
const runde = (x: number) => Math.floor(x + 0.5);
/** Bonus „pro volle 3 Punkte über 8". */
const ueber8 = (v: number) => Math.max(0, Math.floor((v - 8) / 3));

const stufeVon = (akt: OptolithHeldExport['activatable'], id: string): number => {
  const list = akt?.[id];
  if (!list || list.length === 0) return 0;
  return list.reduce((s, e) => s + (e.tier ?? 1), 0);
};

export function optolithHeldZuDsa5(h: OptolithHeldExport, data: OptolithData, lang: Lang = 'de'): Dsa5Held {
  const races = index(data, 'Races', lang);
  const variants = index(data, 'RaceVariants', lang);
  const cultures = index(data, 'Cultures', lang);
  const professions = index(data, 'Professions', lang);
  const profVariants = index(data, 'ProfessionVariants', lang);
  const els = index(data, 'ExperienceLevels', lang);
  const skills = index(data, 'Skills', lang);
  const skillGroups = index(data, 'SkillGroups', lang);
  const cts = index(data, 'CombatTechniques', lang);
  const spells = index(data, 'Spells', lang);
  const cantrips = index(data, 'Cantrips', lang);
  const chants = index(data, 'LiturgicalChants', lang);
  const blessings = index(data, 'Blessings', lang);
  const adv = index(data, 'Advantages', lang);
  const dis = index(data, 'Disadvantages', lang);
  const sa = index(data, 'SpecialAbilities', lang);
  const magTrad = index(data, 'MagicalTraditions', lang);
  const blTrad = index(data, 'BlessedTraditions', lang);
  const hair = index(data, 'HairColors', lang);
  const eyes = index(data, 'EyeColors', lang);
  const social = index(data, 'SocialStatuses', lang);
  const sex = h.sex;

  // Eigenschaften
  const eig = Object.fromEntries(EIGENSCHAFT_KURZ.map((k) => [k, 8])) as Record<Eigenschaft, number>;
  for (const v of h.attr?.values ?? []) {
    const k = kurz(v.id);
    if (k) eig[k] = v.value;
  }
  const race = h.r ? races.univ(h.r) : undefined;
  const speziesModifikator: Partial<Record<Eigenschaft, number>> = {};
  for (const a of (race?.attributeAdjustments as { id: string; value: number }[] | undefined) ?? []) {
    const k = kurz(a.id);
    if (k) speziesModifikator[k] = (speziesModifikator[k] ?? 0) + a.value;
  }
  const sel = kurz(h.attr?.attributeAdjustmentSelected);
  if (sel && typeof race?.attributeAdjustmentsSelectionValue === 'number') {
    speziesModifikator[sel] = (speziesModifikator[sel] ?? 0) + race.attributeAdjustmentsSelectionValue;
  }

  const akt = h.activatable ?? {};

  // Auswahl (sid) in lesbaren Text auflösen
  const auswahlName = (entryLoc: OptolithRow | undefined, sid: string | number | undefined): string | undefined => {
    if (sid === undefined) return undefined;
    if (typeof sid === 'string') {
      return (
        skills.name(sid) ?? cts.name(sid) ?? spells.name(sid) ?? chants.name(sid) ?? cantrips.name(sid) ?? blessings.name(sid) ??
        adv.name(sid) ?? dis.name(sid) ?? sa.name(sid) ?? sid
      );
    }
    const opts = entryLoc?.selectOptions as { id: number | string; name: string }[] | undefined;
    return opts?.find((o) => String(o.id) === String(sid))?.name ?? String(sid);
  };
  const anwendung = (skillId: unknown, appId: unknown): string | undefined => {
    if (typeof skillId !== 'string') return undefined;
    const apps = skills.loc(skillId)?.applications as { id: number; name: string }[] | undefined;
    return apps?.find((a) => String(a.id) === String(appId))?.name;
  };

  const aktivierbar = (prefix: string, idx: ReturnType<typeof index>): HeldAktivierbar[] => {
    const out: HeldAktivierbar[] = [];
    for (const [id, list] of Object.entries(akt)) {
      if (!id.startsWith(prefix) || !Array.isArray(list)) continue;
      for (const e of list) {
        const loc = idx.loc(id);
        let auswahl = auswahlName(loc, e.sid);
        if (e.sid2 !== undefined) {
          const zusatz = anwendung(e.sid, e.sid2) ?? (typeof e.sid2 === 'string' ? e.sid2 : auswahlName(loc, e.sid2));
          auswahl = auswahl ? `${auswahl}: ${zusatz}` : zusatz;
        }
        const levels = idx.univ(id)?.levels;
        out.push({
          id,
          name: idx.name(id) ?? id,
          stufe: e.tier !== undefined && (typeof levels === 'number' ? levels > 1 : true) ? e.tier : undefined,
          auswahl,
        });
      }
    }
    return out.sort((a, b) => a.name.localeCompare(b.name, lang));
  };

  // Herausragende Fertigkeit / Kampftechnik: +1 Höchstwert je Stufe für die Auswahl
  const herausragend = (advId: string) => {
    const m = new Map<string, number>();
    for (const e of akt[advId] ?? []) if (typeof e.sid === 'string') m.set(e.sid, (m.get(e.sid) ?? 0) + (e.tier ?? 1));
    return m;
  };
  const hfSkill = herausragend('ADV_16');
  const hfCt = herausragend('ADV_17');

  const fertigkeiten = (values: Record<string, number> | undefined, idx: ReturnType<typeof index>, alle: boolean): HeldFertigkeit[] => {
    const ids = alle ? (data.Skills?.univ ?? []).map((r) => String(r.id)) : Object.keys(values ?? {});
    return ids
      .map((id) => {
        const u = idx.univ(id);
        const gr = u?.gr !== undefined ? skillGroups.name(String(u.gr)) : undefined;
        const f: HeldFertigkeit = { id, name: idx.name(id) ?? id, fw: values?.[id] ?? 0, probe: probeVon(u) };
        if (alle && gr) f.gruppe = gr;
        if (hfSkill.has(id)) f.herausragend = hfSkill.get(id);
        return f;
      })
      .sort((a, b) => (alle ? 0 : a.name.localeCompare(b.name, lang)));
  };

  // Traditionen und Leiteigenschaften
  const findTradition = (file: 'MagicalTraditions' | 'BlessedTraditions', idx: ReturnType<typeof index>) => {
    for (const t of data[file]?.univ ?? []) {
      const id = String(t.id);
      if ((akt[id]?.length ?? 0) > 0) {
        return { name: idx.name(id) ?? sa.name(id) ?? id, leiteigenschaft: kurz(t.primary) };
      }
    }
    return undefined;
  };
  const traditionMagie = findTradition('MagicalTraditions', magTrad);
  const traditionGeweiht = findTradition('BlessedTraditions', blTrad);

  // Kampftechniken
  const kampftechniken: HeldKampftechnik[] = (data.CombatTechniques?.univ ?? []).map((u) => {
    const id = String(u.id);
    const ktw = h.ct?.[id] ?? 6;
    const fernkampf = Number(u.gr) === 2;
    const leit = ((u.primary as string[] | undefined) ?? []).map(kurz).filter((x): x is Eigenschaft => !!x);
    const leitWert = Math.max(8, ...leit.map((l) => eig[l]));
    const ct: HeldKampftechnik = {
      id,
      name: cts.name(id) ?? id,
      ktw,
      fernkampf,
      leiteigenschaften: leit,
      at: fernkampf ? null : ktw + ueber8(eig.MU),
      pa: fernkampf || u.hasNoParry === true ? null : Math.ceil(ktw / 2) + ueber8(leitWert),
      fk: fernkampf ? ktw + ueber8(eig.FF) : null,
    };
    if (hfCt.has(id)) ct.herausragend = hfCt.get(id);
    return ct;
  });

  // Abgeleitete Werte
  const st = (id: string) => stufeVon(akt, id);
  const zauberer = (akt.ADV_50?.length ?? 0) > 0;
  const geweiht = (akt.ADV_12?.length ?? 0) > 0;
  const a = h.attr ?? {};
  const abgeleitet = {
    lep: Number(race?.lp ?? 0) + 2 * eig.KO + st('ADV_25') - st('DISADV_28') + (a.lp ?? 0) - (a.permanentLP?.lost ?? 0),
    asp: zauberer
      ? 20 + (traditionMagie?.leiteigenschaft ? eig[traditionMagie.leiteigenschaft] : 0) + st('ADV_23') - st('DISADV_26') + (a.ae ?? 0) -
        (a.permanentAE?.lost ?? 0) + (a.permanentAE?.redeemed ?? 0)
      : null,
    kap: geweiht
      ? 20 + (traditionGeweiht?.leiteigenschaft ? eig[traditionGeweiht.leiteigenschaft] : 0) + st('ADV_24') - st('DISADV_27') + (a.kp ?? 0) -
        (a.permanentKP?.lost ?? 0) + (a.permanentKP?.redeemed ?? 0)
      : null,
    sk: Number(race?.spi ?? 0) + runde((eig.MU + eig.KL + eig.IN) / 6) + st('ADV_26') - st('DISADV_29'),
    zk: Number(race?.tou ?? 0) + runde((eig.KO + eig.KO + eig.KK) / 6) + st('ADV_27') - st('DISADV_30'),
    aw: runde(eig.GE / 2),
    ini: runde((eig.MU + eig.GE) / 2),
    gs: Number(race?.mov ?? 8) + st('ADV_9') - st('DISADV_4'),
    schip: 3 + st('ADV_14') - st('DISADV_31'),
  };

  const elU = h.el ? els.univ(h.el) : undefined;
  const erfahrungsgrad = elU
    ? {
        id: h.el!,
        name: els.name(h.el) ?? h.el!,
        ap: Number(elU.ap),
        maxEigenschaft: Number(elU.maxAttributeValue),
        maxFertigkeit: Number(elU.maxSkillRating),
        maxKampftechnik: Number(elU.maxCombatTechniqueRating),
        maxEigenschaftSumme: Number(elU.maxTotalAttributeValues),
        maxZauber: Number(elU.maxSpellsLiturgicalChants),
      }
    : undefined;

  const ausruestung: HeldGegenstand[] = Object.values(h.belongings?.items ?? {}).map((it) => {
    const g: HeldGegenstand = { name: String(it.name ?? '?'), anzahl: Number(it.amount ?? 1) };
    if (typeof it.weight === 'number') g.gewicht = it.weight;
    if (typeof it.combatTechnique === 'string') {
      const flat = Number(it.damageFlat ?? 0);
      g.waffe = {
        kampftechnik: cts.name(it.combatTechnique) ?? it.combatTechnique,
        tp: typeof it.damageDiceNumber === 'number' ? `${it.damageDiceNumber}W${it.damageDiceSides ?? 6}${flat > 0 ? `+${flat}` : flat < 0 ? flat : ''}` : undefined,
        at: typeof it.at === 'number' ? it.at : undefined,
        pa: typeof it.pa === 'number' ? it.pa : undefined,
        reichweite: typeof it.reach === 'number' ? it.reach : undefined,
      };
    }
    if (typeof it.pro === 'number' || typeof it.enc === 'number') {
      g.ruestung = { rs: it.pro as number | undefined, be: it.enc as number | undefined };
    }
    return g;
  });

  const p = h.pers ?? {};
  const persoenlich: Record<string, string> = {};
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined || v === null || v === '') continue;
    if (k === 'haircolor') persoenlich[k] = hair.name(String(v)) ?? String(v);
    else if (k === 'eyecolor') persoenlich[k] = eyes.name(String(v)) ?? String(v);
    else if (k === 'socialstatus') persoenlich[k] = social.name(String(v)) ?? String(v);
    else persoenlich[k] = String(v);
  }
  const purse = h.belongings?.purse ?? {};

  return {
    quelle: 'optolith',
    optolithVersion: h.clientVersion,
    optolithId: h.id,
    phase: h.phase ?? 3,
    name: h.name,
    avatar: h.avatar,
    geschlecht: sex,
    spezies: races.name(h.r),
    variante: variants.name(h.rv),
    kultur: cultures.name(h.c),
    profession: [professions.name(h.p, sex), profVariants.name(h.pv, sex)].filter(Boolean).join(' – ') || undefined,
    erfahrungsgrad,
    apGesamt: h.ap?.total ?? 0,
    eigenschaften: eig,
    speziesModifikator,
    abgeleitet,
    traditionMagie,
    traditionGeweiht,
    talente: fertigkeiten(h.talents, skills, true),
    kampftechniken,
    vorteile: aktivierbar('ADV_', adv),
    nachteile: aktivierbar('DISADV_', dis),
    sonderfertigkeiten: aktivierbar('SA_', sa),
    zauber: fertigkeiten(h.spells, spells, false),
    zaubertricks: (h.cantrips ?? []).map((id) => cantrips.name(id) ?? id),
    liturgien: fertigkeiten(h.liturgies, chants, false),
    segnungen: (h.blessings ?? []).map((id) => blessings.name(id) ?? id),
    ausruestung,
    geld: {
      dukaten: Number(purse.d ?? 0) || 0,
      silber: Number(purse.s ?? 0) || 0,
      heller: Number(purse.h ?? 0) || 0,
      kreuzer: Number(purse.k ?? 0) || 0,
    },
    persoenlich,
  };
}

// ---------------------------------------------------------------- Regelprüfung

const REGELWERK_ERSCHAFFUNG = `${REGELWIKI}`;
const warn = (ruleId: string, messageKey: string, path: string, params: RuleIssue['params']): RuleIssue => ({
  ruleId,
  severity: 'warnung',
  messageKey,
  params,
  path,
  sourceUrl: REGELWERK_ERSCHAFFUNG,
});

/** Höchstwert einer Fertigkeit: höchste Probeneigenschaft + 2 (+ Herausragende Fertigkeit). */
function fwGrenze(held: Dsa5Held, f: HeldFertigkeit): number {
  const hoechste = Math.max(8, ...f.probe.map((e) => held.eigenschaften[e]));
  return hoechste + 2 + (f.herausragend ?? 0);
}

export const dsa5HeldRules: Rule<Dsa5Held, null>[] = [
  {
    id: 'dsa5.held.eigenschaftMax',
    description: 'Bei der Erschaffung darf keine Eigenschaft das Maximum des Erfahrungsgrads (plus Speziesmodifikator) übersteigen.',
    check(h) {
      if (h.phase >= 3 || !h.erfahrungsgrad) return [];
      const out: RuleIssue[] = [];
      for (const e of EIGENSCHAFT_KURZ) {
        const max = h.erfahrungsgrad.maxEigenschaft + (h.speziesModifikator[e] ?? 0);
        if (h.eigenschaften[e] > max) out.push(warn('dsa5.held.eigenschaftMax', 'dsa5.held.eigenschaftMax', `eigenschaften.${e}`, { name: e, wert: h.eigenschaften[e], max }));
      }
      return out;
    },
  },
  {
    id: 'dsa5.held.eigenschaftSumme',
    description: 'Bei der Erschaffung darf die Summe der Eigenschaften das Maximum des Erfahrungsgrads nicht übersteigen.',
    check(h) {
      if (h.phase >= 3 || !h.erfahrungsgrad) return [];
      const summe = EIGENSCHAFT_KURZ.reduce((s, e) => s + h.eigenschaften[e], 0);
      const max = h.erfahrungsgrad.maxEigenschaftSumme;
      return summe > max ? [warn('dsa5.held.eigenschaftSumme', 'dsa5.held.eigenschaftSumme', 'eigenschaften', { wert: summe, max })] : [];
    },
  },
  {
    id: 'dsa5.held.fwMax',
    description: 'Ein Fertigkeitswert darf höchstens höchste Probeneigenschaft + 2 betragen, bei der Erschaffung zusätzlich das Maximum des Erfahrungsgrads.',
    check(h) {
      const out: RuleIssue[] = [];
      const pruefe = (list: HeldFertigkeit[], pfad: string, elMax: number | undefined) =>
        list.forEach((f, i) => {
          let max = fwGrenze(h, f);
          if (h.phase < 3 && elMax !== undefined) max = Math.min(max, elMax + (f.herausragend ?? 0));
          if (f.fw > max) out.push(warn('dsa5.held.fwMax', 'dsa5.held.fwMax', `${pfad}.${i}`, { name: f.name, wert: f.fw, max }));
        });
      pruefe(h.talente, 'talente', h.erfahrungsgrad?.maxFertigkeit);
      pruefe(h.zauber, 'zauber', h.erfahrungsgrad?.maxFertigkeit);
      pruefe(h.liturgien, 'liturgien', h.erfahrungsgrad?.maxFertigkeit);
      return out;
    },
  },
  {
    id: 'dsa5.held.ktwMax',
    description: 'Ein Kampftechnikwert darf höchstens höchste Leiteigenschaft + 2 betragen, bei der Erschaffung zusätzlich das Maximum des Erfahrungsgrads.',
    check(h) {
      const out: RuleIssue[] = [];
      h.kampftechniken.forEach((k, i) => {
        const leit = Math.max(8, ...k.leiteigenschaften.map((e) => h.eigenschaften[e]));
        let max = leit + 2 + (k.herausragend ?? 0);
        if (h.phase < 3 && h.erfahrungsgrad) max = Math.min(max, h.erfahrungsgrad.maxKampftechnik + (k.herausragend ?? 0));
        if (k.ktw > max) out.push(warn('dsa5.held.ktwMax', 'dsa5.held.ktwMax', `kampftechniken.${i}`, { name: k.name, wert: k.ktw, max }));
      });
      return out;
    },
  },
  {
    id: 'dsa5.held.zauberAnzahl',
    description: 'Bei der Erschaffung ist die Zahl der Zauber und Liturgien je Erfahrungsgrad begrenzt.',
    check(h) {
      if (h.phase >= 3 || !h.erfahrungsgrad) return [];
      const n = h.zauber.length + h.liturgien.length;
      const max = h.erfahrungsgrad.maxZauber;
      return n > max ? [warn('dsa5.held.zauberAnzahl', 'dsa5.held.zauberAnzahl', 'zauber', { wert: n, max })] : [];
    },
  },
];
