import { describe, expect, it } from 'vitest';
import { abenteuerRules, Abenteuer, checkAll, heilen, Kampf, naechsterZug, nachInitiative, schadenAnwenden, Szene, t, type AbenteuerPaket, type Kaempfer } from '../src';

const k = (name: string, ini: number | null, extra: Partial<Kaempfer> = {}): Kaempfer => ({
  id: name, name, seite: 'held', ref: null, ini, iniBasis: 0, lp: 30, lpMax: 30, ap: null, apMax: null, rs: 0, zustaende: [], besiegt: false, ...extra,
});

describe('Kampf', () => {
  it('sortiert nach INI, ohne INI ans Ende, Gleichstand nach Basis', () => {
    const order = nachInitiative([k('A', 10), k('B', null), k('C', 14), k('D', 10, { iniBasis: 12 })]);
    expect(order.map((x) => x.name)).toEqual(['C', 'D', 'A', 'B']);
  });
  it('nächster Zug überspringt Besiegte und zählt Runden, Zustände laufen ab', () => {
    let kampf = Kampf.parse({
      kaempfer: [k('A', 15), k('B', 12, { besiegt: true }), k('C', 8, { zustaende: [{ name: 'Paralyse', runden: 1 }, { name: 'Schmerz', stufe: 1 }] })],
    });
    kampf = naechsterZug(kampf);
    expect(nachInitiative(kampf.kaempfer)[kampf.amZug]!.name).toBe('C');
    kampf = naechsterZug(kampf);
    expect(kampf.runde).toBe(2);
    expect(nachInitiative(kampf.kaempfer)[kampf.amZug]!.name).toBe('A');
    expect(kampf.kaempfer.find((x) => x.name === 'C')!.zustaende.map((z) => z.name)).toEqual(['Schmerz']);
  });
  it('DSA5: TP minus RS, D&D: Schaden direkt', () => {
    const r = schadenAnwenden(k('Ork', 10, { rs: 2, lp: 10, lpMax: 20 }), 'dsa5', 7);
    expect(r.abzug).toBe(5);
    expect(r.kaempfer.lp).toBe(5);
    expect(schadenAnwenden(k('Ork', 10, { rs: 3 }), 'dsa5', 2).abzug).toBe(0);
    const d = schadenAnwenden(k('Goblin', 10, { lp: 7, lpMax: 7, rs: 15 }), 'dnd2024', 9);
    expect(d.kaempfer.lp).toBe(0);
    expect(d.kaempfer.besiegt).toBe(true);
    expect(heilen(d.kaempfer, 3).besiegt).toBe(false);
  });
});

describe('Abenteuer-Prüfung', () => {
  const szene = (titel: string, extra: Partial<Szene> = {}) => Szene.parse({ titel, ...extra });
  const paket: AbenteuerPaket = {
    abenteuer: Abenteuer.parse({ name: 'Test', system: 'dsa5' }),
    szenen: [
      { id: 's1', data: szene('Lager', { ausgaenge: ['s2'], proben: [{ id: 'p1', system: 'dsa5', talentId: 'x', name: 'Sinnesschärfe', probe: ['KL', 'IN', 'IN'], mod: null }] }) },
      { id: 's2', data: szene('Rotfurt', { ausgaenge: ['weg'], beteiligte: [{ art: 'nsc', ref: 'n9', name: 'Bogdan', notiz: '' }] }) },
      { id: 's3', data: szene('Ende', { ende: true }) },
      { id: 's4', data: szene('Sackgasse') },
    ],
    nscs: [],
    quests: [{ id: 'q1', data: { titel: 'Mittagsfrau', status: 'offen', ziele: [], hinweise: [], belohnung: '' } }],
    begegnungen: [{ id: 'b1', data: { name: 'Feld', szeneId: 's3', gegner: [{ libraryId: 'dsa5:eigen:ilka', name: 'Ilka', anzahl: 1 }], taktik: '' } }],
  };
  const ctx = { data: { bibliothek: new Map([['dsa5:eigen:ilka', { name: 'Ilka', hatQuelle: false }]]) } };

  it('findet alle Arten von Problemen', () => {
    const r = checkAll(paket, 'abenteuer:1', abenteuerRules, ctx, []);
    const keys = r.issues.map((i) => i.messageKey).sort();
    expect(keys).toEqual([
      'abenteuer.ausgangFehlt',
      'abenteuer.beteiligterFehlt',
      'abenteuer.gegnerOhneQuelle',
      'abenteuer.probeOhneMod',
      'abenteuer.questOhneZiel',
      'abenteuer.szeneOhneAusgang',
    ]);
    for (const i of r.issues) expect(t('de', i.messageKey, i.params)).not.toMatch(/\{/);
  });
  it('SL-Entscheid schaltet genau einen Hinweis ab', () => {
    const r = checkAll(paket, 'abenteuer:1', abenteuerRules, ctx, [
      { ruleId: 'abenteuer.szeneOhneAusgang', targetId: 'abenteuer:1', path: 'szene.s4', reason: 'Offenes Ende', author: 'galak', decidedAt: '2026-12-09' },
    ]);
    expect(r.open.map((i) => i.messageKey)).not.toContain('abenteuer.szeneOhneAusgang');
    expect(r.issues.length - r.open.length).toBe(1);
  });
});
