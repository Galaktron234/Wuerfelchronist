import { describe, expect, it } from 'vitest';
import { dsa5 } from '../src';

const werte: dsa5.Eigenschaftswerte = { MU: 13, KL: 15, IN: 13, CH: 13, FF: 12, GE: 12, KO: 12, KK: 11 };

describe('DSA5 Fertigkeitsprobe', () => {
  it('gelingt ohne Ausgleich mit vollem FW', () => {
    const r = dsa5.fertigkeitsprobe({ eigenschaften: ['KL', 'KL', 'IN'], werte, fw: 7, modifikator: 0, wuerfe: [3, 10, 12] });
    expect(r).toMatchObject({ art: 'gelungen', gelungen: true, fpUebrig: 7, qs: 3 });
  });
  it('verbraucht FP für Überwürfe', () => {
    const r = dsa5.fertigkeitsprobe({ eigenschaften: ['KL', 'KL', 'IN'], werte, fw: 6, modifikator: -1, wuerfe: [7, 16, 4] });
    // Zielwerte 14/14/12, Überwurf 2 → 4 FP übrig → QS 2
    expect(r.zielwerte).toEqual([14, 14, 12]);
    expect(r).toMatchObject({ gelungen: true, fpUebrig: 4, qs: 2 });
  });
  it('misslingt, wenn FP nicht reichen', () => {
    const r = dsa5.fertigkeitsprobe({ eigenschaften: ['MU', 'IN', 'CH'], werte, fw: 2, modifikator: 0, wuerfe: [16, 5, 5] });
    expect(r).toMatchObject({ art: 'misslungen', gelungen: false, fpUebrig: -1, qs: 0 });
  });
  it('gibt QS 1 bei 0 übrigen FP', () => {
    const r = dsa5.fertigkeitsprobe({ eigenschaften: ['MU', 'IN', 'CH'], werte, fw: 3, modifikator: 0, wuerfe: [16, 5, 5] });
    expect(r).toMatchObject({ gelungen: true, fpUebrig: 0, qs: 1 });
  });
  it('erkennt Patzer und kritischen Erfolg', () => {
    expect(dsa5.fertigkeitsprobe({ eigenschaften: ['MU', 'IN', 'CH'], werte, fw: 18, modifikator: 0, wuerfe: [20, 20, 1] }).art).toBe('patzer');
    expect(dsa5.fertigkeitsprobe({ eigenschaften: ['MU', 'IN', 'CH'], werte, fw: 0, modifikator: -5, wuerfe: [1, 1, 19] }).art).toBe('kritischer-erfolg');
    expect(dsa5.fertigkeitsprobe({ eigenschaften: ['MU', 'IN', 'CH'], werte, fw: 0, modifikator: 0, wuerfe: [1, 1, 1] }).art).toBe('spektakulaerer-erfolg');
  });
  it('lehnt ungültige Würfe ab', () => {
    expect(() => dsa5.fertigkeitsprobe({ eigenschaften: ['MU', 'IN', 'CH'], werte, fw: 3, modifikator: 0, wuerfe: [0, 5, 21] })).toThrow();
  });
  it('QS-Tabelle', () => {
    expect([0, 3, 4, 6, 7, 10, 13, 16, 20].map(dsa5.qualitaetsstufe)).toEqual([1, 1, 2, 2, 3, 4, 5, 6, 6]);
  });
});

describe('DSA5 Kampf', () => {
  it('Einzelprobe mit Bestätigung', () => {
    expect(dsa5.einzelprobe(14, 0, 1)).toEqual({ gelungen: true, bestaetigungNoetig: 'kritisch' });
    expect(dsa5.einzelprobe(14, 0, 20)).toEqual({ gelungen: false, bestaetigungNoetig: 'patzer' });
    expect(dsa5.einzelprobe(14, -2, 13).gelungen).toBe(false);
  });
  it('Schmerzstufen nach LeP', () => {
    expect([33, 24, 16, 8, 5].map((l) => dsa5.schmerzstufe(l, 33))).toEqual([0, 1, 2, 3, 4]);
  });
  it('erhält bei höchstens fünf LeP genau eine zusätzliche Schmerzstufe', () => {
    expect(dsa5.schmerzstufe(5, 16)).toBe(3);
    expect(dsa5.schmerzstufe(4, 16)).toBe(4);
    expect(dsa5.schmerzstufe(5, 8)).toBe(2);
  });
  it('SP nie negativ', () => {
    expect(dsa5.schadenspunkte(3, 5)).toBe(0);
    expect(dsa5.schadenspunkte(9, 2)).toBe(7);
  });
});
