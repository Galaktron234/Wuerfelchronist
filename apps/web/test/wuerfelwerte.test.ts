import { describe, expect, it } from 'vitest';
import type { Bild } from '../src/lib/wuerfel/bild';
import { auswerten, STANDARD, type GefundenerWuerfel } from '../src/lib/wuerfel/erkennung';
import { anlernen, bekannteWerte, drehungen, lesen, musterAus, WERTE, WUERFEL_ARTEN, type Muster } from '../src/lib/wuerfel/lesen';
import { messungUebernehmen, neuerSatz } from '../src/lib/wuerfel/saetze';
import { artLabel, d20Wert, gueltigerWert, w100Wert, wurfText } from '../src/lib/wuerfel/werte';
import { szene } from './wuerfelbild';

const ROT: [number, number, number] = [180, 30, 38];
const bild = (wert: number, drehung = 0, seed = 41) => szene({ breite: 480, hoehe: 360, seed,
  wuerfel: [{ x: 240, y: 180, r: 44, farbe: ROT, wert, drehung }] });
const leer = szene({ breite: 480, hoehe: 360, seed: 1 });
const messen = (wert: number, drehung = 0, seed = 41) => {
  const gross = bild(wert, drehung, seed);
  const w = auswerten(gross, leer, STANDARD).wuerfel[0]!;
  return { gross, w };
};

describe('Würfelarten und bestätigte Werte', () => {
  it('akzeptiert nur die tatsächlichen Seiten aller unterstützten Würfel', () => {
    for (const art of WUERFEL_ARTEN) {
      expect(WERTE[art].every((wert) => gueltigerWert(art, wert)), art).toBe(true);
      for (const wert of [-1, 0.5, 101, NaN, Infinity]) expect(gueltigerWert(art, wert), `${art}: ${wert}`).toBe(false);
    }
    expect(WERTE.w10z).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90]);
    expect(gueltigerWert('w10z', 1)).toBe(false);
    expect(gueltigerWert('w10', 0)).toBe(false);
    expect(gueltigerWert('w100', 100)).toBe(true);
    expect(gueltigerWert('w100', 0)).toBe(false);
  });

  it('bildet alle 100 W100-Ergebnisse einschließlich 00 + 0 = 100 eindeutig ab', () => {
    const ergebnisse = WERTE.w10z.flatMap((zehner) => WERTE.w10.map((einer) => w100Wert(zehner, einer)));
    expect([...ergebnisse].sort((a, b) => a - b)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
    expect(w100Wert(0, 10)).toBe(100);
    expect(w100Wert(0, 1)).toBe(1);
    expect(w100Wert(90, 9)).toBe(99);
    expect(w100Wert(90, 10)).toBe(90);
    expect(() => w100Wert(5, 2)).toThrow(RangeError);
    expect(() => w100Wert(10, 11)).toThrow(RangeError);
  });

  it('wendet Vorteil/Nachteil an und lehnt falsche Anzahlen oder Werte ab', () => {
    expect(d20Wert([17], 'normal')).toBe(17);
    expect(d20Wert([3, 18], 'vorteil')).toBe(18);
    expect(d20Wert([3, 18], 'nachteil')).toBe(3);
    expect(d20Wert([12, 12], 'nachteil')).toBe(12);
    expect(() => d20Wert([17, 2], 'normal')).toThrow(RangeError);
    expect(() => d20Wert([17], 'vorteil')).toThrow(RangeError);
    expect(() => d20Wert([17, 2, 20], 'nachteil')).toThrow(RangeError);
    expect(() => d20Wert([0, 20], 'vorteil')).toThrow(RangeError);
  });

  it('erhält Reihenfolge und Einzelwerte im Protokolltext', () => {
    expect(wurfText([{ art: 'w20', wert: 3 }, { art: 'w20', wert: 18 }, { art: 'w6', wert: 4 }]))
      .toBe('W20: 3 · W20: 18 · W6: 4');
    expect(wurfText([{ art: 'w100', wert: 100 }], 'en')).toBe('d100: 100');
    expect(artLabel('w10z')).toContain('00–90');
    expect(() => wurfText([{ art: 'w4', wert: 5 }])).toThrow(RangeError);
  });
});

describe('Anlernen und Lesen aller physischen Würfelarten', () => {
  it.each(WUERFEL_ARTEN)('liest eine angelernte %s-Seite auch gedreht', { timeout: 15_000 }, (art) => {
    const muster = WERTE[art].map((wert): Muster => {
      const { gross, w } = messen(wert);
      return { wert, daten: musterAus(gross, w, art) };
    });
    const wert = art === 'w10z' ? 70 : WERTE[art].at(-1)!;
    const { gross, w } = messen(wert, 0.47, 74);
    const l = lesen(drehungen(gross, w, art), muster, art);
    expect(l.wert).toBe(wert);
    expect(l.guete).toBeGreaterThan(0.75);
    expect(bekannteWerte(muster, art).size).toBe(WERTE[art].length);
  });

  it('erfasst beim W4 auch eine Beschriftung nahe der Spitze statt nur der leeren Mitte', () => {
    const ziffern = [
      ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
      ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
      ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
      ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    ];
    const dreieck = (wert: number, winkel = 0): Bild => {
      const daten = new Uint8ClampedArray(200 * 200 * 4);
      for (let y = 0; y < 200; y++) for (let x = 0; x < 200; x++) {
        const u = (x - 100) * Math.cos(winkel) + (y - 100) * Math.sin(winkel);
        const v = -(x - 100) * Math.sin(winkel) + (y - 100) * Math.cos(winkel);
        const innen = v >= -60 && v <= 30 && Math.abs(u) <= (v + 60) / Math.sqrt(3);
        const spalte = Math.floor(u / 2 + 2.5), zeile = Math.floor((v + 34) / 2 + 3.5);
        const zahl = innen && spalte >= 0 && spalte < 5 && zeile >= 0 && zeile < 7 && ziffern[wert - 1]![zeile]![spalte] === '1';
        daten.set(zahl ? [240, 240, 230, 255] : innen ? [170, 35, 40, 255] : [30, 95, 55, 255], (y * 200 + x) * 4);
      }
      return { breite: 200, hoehe: 200, daten };
    };
    const hintergrund: Bild = { breite: 200, hoehe: 200, daten: new Uint8ClampedArray(200 * 200 * 4) };
    for (let i = 0; i < hintergrund.daten.length; i += 4) hintergrund.daten.set([30, 95, 55, 255], i);
    const lage = (b: Bild) => auswerten(b, hintergrund, STANDARD).wuerfel[0]!;
    const muster = [1, 2, 3, 4].map((wert) => {
      const b = dreieck(wert);
      return { wert, daten: musterAus(b, lage(b), 'w4') };
    });
    for (const wert of [1, 2, 3, 4]) {
      const b = dreieck(wert, Math.PI / 10);
      expect(lesen(drehungen(b, lage(b), 'w4'), muster, 'w4').wert).toBe(wert);
    }
  });

  it('zählt ungültige oder beschädigte Vorlagen nicht als vollständig angelernte Seiten', () => {
    const { gross, w } = messen(1);
    const a = musterAus(gross, w, 'w4');
    const fast = [1, 2, 3, 99].map((wert) => ({ wert, daten: a }));
    expect(bekannteWerte(fast, 'w4').size).toBe(3);
    expect(lesen([a], fast, 'w4').sicher).toBe(false);
    expect(lesen([a], [{ wert: 4, daten: new Float32Array([NaN]) }], 'w4').wert).toBeNull();
    expect(lesen([], fast, 'w4').wert).toBeNull();
    expect(() => anlernen([], 7, a, 'w6')).toThrow(RangeError);
    expect(() => anlernen([], 1, new Float32Array([NaN]), 'w4')).toThrow(RangeError);
  });

  it('behält vier unabhängige Vorlagen je Seite', () => {
    const { gross, w } = messen(1);
    const a = musterAus(gross, w, 'w4');
    let muster: Muster[] = [];
    for (let i = 0; i < 7; i++) muster = anlernen(muster, 1, a, 'w4');
    expect(muster).toHaveLength(4);
    const vorher = muster[0]!.daten[0];
    a[0] = 12345;
    expect(muster[0]!.daten[0]).toBe(vorher);
  });

  it('bindet Messwerte an die Kamera und lernt bei Kameratausch neu', () => {
    const { gross, w } = messen(3);
    const muster = musterAus(gross, w, 'w6');
    const s = neuerSatz({ spieler: 'Mira', heldId: null, art: 'w6', anzahl: 2, bezeichnung: 'rot', kameraId: 'alt' });
    const a = messungUebernehmen(s, w, 3, muster, 'alt');
    const b = messungUebernehmen(a, w, 4, muster, 'alt');
    expect(b.muster.map((m) => m.wert)).toEqual([3, 4]);
    const c = messungUebernehmen(b, w, 5, muster, 'neu');
    expect(c.kameraId).toBe('neu');
    expect(c.farbProben).toBe(1);
    expect(c.muster.map((m) => m.wert)).toEqual([5]);
    expect(() => messungUebernehmen(c, w, 7, muster)).toThrow(RangeError);
    expect(() => messungUebernehmen(c, { ...w, flaeche: NaN }, 1, muster)).toThrow(RangeError);
  });
});

describe('Unterschiedliche eingemessene Größen', () => {
  const hg = szene({ seed: 1 });
  const w = (r: number, x = 160) => ({ x, y: 120, r, farbe: ROT, wert: 1 });
  const messenGroesse = (r: number): GefundenerWuerfel => auswerten(szene({ seed: 9, wuerfel: [w(r)] }), hg, STANDARD).wuerfel[0]!;

  it('teilt einen bekannten großen Einzelwürfel nicht nach der kleineren W20-Größe auf', () => {
    const klein = messenGroesse(12), gross = messenGroesse(22);
    const a = auswerten(szene({ seed: 9, wuerfel: [w(12, 70), w(22, 240)] }), hg,
      { ...STANDARD, wuerfelFlaeche: klein.flaeche, wuerfelFlaechen: [klein.flaeche, gross.flaeche] });
    expect(a.wuerfel).toHaveLength(2);
    expect(Math.abs(a.wuerfel[0]!.mitte.x * 320 - 70)).toBeLessThan(3);
    expect(Math.abs(a.wuerfel[1]!.mitte.x * 320 - 240)).toBeLessThan(3);
    // Aus der Fläche allein ist der große Würfel nicht von mehreren kleinen zu unterscheiden.
    expect(a.anzahlUnsicher).toBe(true);
  });

  it('verwendet auch nur im Würfelsatz gemessene Größen für anliegende Würfel', () => {
    const klein = messenGroesse(16);
    const a = auswerten(szene({ seed: 9, wuerfel: [w(16, 140), w(16, 170)] }), hg,
      { ...STANDARD, wuerfelFlaeche: null, wuerfelFlaechen: [klein.flaeche] });
    expect(a.wuerfel).toHaveLength(2);
  });
});
