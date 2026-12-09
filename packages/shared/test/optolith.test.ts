import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { dsa5 } from '../src';

const DIR = resolve(import.meta.dirname, '../../../data/dsa5/optolith-1.5.2');
const read = (lang: string, f: string) => {
  try {
    return (parse(readFileSync(resolve(DIR, lang, `${f}.yaml`), 'utf8')) ?? []) as dsa5.OptolithRow[];
  } catch {
    return [];
  }
};
const files = [...dsa5.OPTOLITH_FILES.map((f) => f.file), 'Attributes', 'Books', 'Properties', 'Aspects', 'MagicalTraditions', 'BlessedTraditions', 'CombatTechniques', 'EquipmentGroups', 'Races', 'RaceVariants', 'Cultures', 'Professions', 'ProfessionVariants', 'ExperienceLevels', 'SkillGroups', 'HairColors', 'EyeColors', 'SocialStatuses'];
const data: dsa5.OptolithData = Object.fromEntries(files.map((f) => [f, { univ: read('univ', f), de: read('de-DE', f), en: read('en-US', f) }]));
const entries = dsa5.optolithToEntries(data, '2026-12-08T00:00:00Z');
const find = (name: string) => entries.find((e) => e.name === name);

describe('Optolith-Import', () => {
  it('liefert alle Bereiche', () => {
    const kinds = new Set(entries.map((e) => e.kind));
    for (const k of ['zauber', 'liturgie', 'sonderfertigkeit', 'vorteil', 'nachteil', 'talent', 'waffe', 'ruestung', 'alchimie', 'zustand']) {
      expect(kinds.has(k as never), k).toBe(true);
    }
    expect(entries.length).toBeGreaterThan(3000);
    expect(entries.some((e) => e.id.endsWith('_0'))).toBe(false);
    expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length);
  });

  it('Adlerauge: Probe, Merkmal, Quelle, englischer Name', () => {
    const e = find('Adlerauge')!;
    expect(e.kind).toBe('zauber');
    const w = (e.data as { werte: Record<string, unknown> }).werte;
    expect(w.probe).toEqual(['KL', 'IN', 'FF']);
    expect(w.ic).toBe('B');
    expect(w.traditionen).toEqual(['Elfen', 'Druiden']);
    expect(e.source?.title).toBe('Regelwerk');
    expect(e.source?.page).toBe('287');
    expect(e.tags).toContain('Eagle Eye');
    expect(e.source?.url).toContain('ulisses-regelwiki.de');
  });

  it('Waffen landen bei Waffen mit Kampftechnik', () => {
    const dolch = find('Dolch')!;
    expect(dolch.kind).toBe('waffe');
    const special = (dolch.data as { werte: { special: Record<string, unknown> } }).werte.special;
    expect(special.kampftechnik).toBe('Dolche');
  });

  it('Namen aus Werteblöcken werden vergleichbar', () => {
    expect(dsa5.normalisiereRegelname('Wuchtschlag II')).toBe('wuchtschlag');
    expect(dsa5.normalisiereRegelname('Finte I (Dolche)')).toBe('finte');
    const sf = new Set(entries.filter((e) => e.kind === 'sonderfertigkeit').map((e) => dsa5.normalisiereRegelname(e.name)));
    expect(sf.has('wuchtschlag')).toBe(true);
  });
});

describe('Optolith-Held', () => {
  const raw = JSON.parse(readFileSync(resolve(import.meta.dirname, 'fixtures/optolith-held-test.json'), 'utf8')) as dsa5.OptolithHeldExport;
  const h = dsa5.optolithHeldZuDsa5(raw, data, 'de');

  it('berücksichtigt Kampfreflexe und den AsP-Faktor einer magischen Tradition', () => {
    const reflektiert = structuredClone(raw);
    reflektiert.activatable = { ...reflektiert.activatable, SA_51: [{ tier: 3 }] };
    expect(dsa5.optolithHeldZuDsa5(reflektiert, data).abgeleitet.ini).toBe(h.abgeleitet.ini + 3);
    const barde = structuredClone(raw);
    barde.activatable = { ...barde.activatable, ADV_50: [{}], SA_677: [{}] };
    barde.attr!.values!.find((v) => v.id === 'ATTR_4')!.value = 15;
    expect(dsa5.optolithHeldZuDsa5(barde, data).abgeleitet.asp).toBe(28); // 20 + aufgerundet 15/2
  });

  it('löst Herkunft und Erfahrungsgrad auf', () => {
    expect(h.spezies).toBe('Menschen');
    expect(h.variante).toBe('Thorwaler');
    expect(h.kultur).toBe('Thorwaler');
    expect(h.profession).toBe('Söldner – Leichtgerüsteter');
    expect(h.erfahrungsgrad?.name).toBe('Erfahren');
    expect(h.speziesModifikator).toEqual({ CH: 1 });
  });

  it('übernimmt Eigenschaften und berechnet abgeleitete Werte', () => {
    expect(h.eigenschaften).toEqual({ MU: 12, KL: 10, IN: 13, CH: 9, FF: 9, GE: 9, KO: 14, KK: 14 });
    // LeP: Menschen 5 + 2×KO 14 = 33
    expect(h.abgeleitet.lep).toBe(33);
    expect(h.abgeleitet.asp).toBeNull();
    expect(h.abgeleitet.kap).toBeNull();
    // SK: -5 + (12+10+13)/6 = 5,83 → 6 → 1; ZK: -5 + (14+14+14)/6 = 7 → 2
    expect(h.abgeleitet.sk).toBe(1);
    expect(h.abgeleitet.zk).toBe(2);
    expect(h.abgeleitet.aw).toBe(5);
    expect(h.abgeleitet.ini).toBe(11);
    expect(h.abgeleitet.gs).toBe(8);
    expect(h.abgeleitet.schip).toBe(3);
  });

  it('Talente mit Probe, Kampftechniken mit AT/PA', () => {
    expect(h.talente).toHaveLength(59);
    const ueberreden = h.talente.find((t) => t.id === 'TAL_35')!;
    expect(ueberreden.name).toBe('Kriegskunst');
    expect(ueberreden.fw).toBe(6);
    expect(ueberreden.probe).toHaveLength(3);
    const ct12 = h.kampftechniken.find((k) => k.id === 'CT_12')!;
    // KtW 12, MU 12 → AT 13; PA = 6 + Bonus der Leiteigenschaft
    expect(ct12.at).toBe(13);
    const armbrust = h.kampftechniken.find((k) => k.id === 'CT_1')!;
    expect(armbrust.fk).toBe(10);
    expect(armbrust.at).toBeNull();
    expect(h.kampftechniken.find((k) => k.id === 'CT_6')!.herausragend).toBe(1);
  });

  it('Vorteile, Nachteile und SF mit Stufe und Auswahl', () => {
    expect(h.vorteile.map((v) => v.name)).toContain('Basiliskentöter');
    expect(h.nachteile.map((v) => v.name)).toEqual(['Farbenblind']);
    const sprachen = h.sonderfertigkeiten.filter((s) => s.id === 'SA_29');
    expect(sprachen).toHaveLength(2);
    expect(sprachen.every((s) => s.auswahl && !/^\d+$/.test(s.auswahl))).toBe(true);
    const spez = h.sonderfertigkeiten.find((s) => s.id === 'SA_9')!;
    expect(spez.auswahl).toBe('Kriegskunst: Partisanenkampf');
    expect(h.sonderfertigkeiten.find((s) => s.id === 'SA_67')!.stufe).toBe(1);
  });

  it('Ausrüstung und Geld', () => {
    expect(h.ausruestung[0]!.waffe?.tp).toBe('1W6+1');
    expect(h.geld.dukaten).toBe(100);
  });
});
