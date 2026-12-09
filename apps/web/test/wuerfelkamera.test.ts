import { describe, expect, it } from 'vitest';
import { mitteln, verkleinern } from '../src/lib/wuerfel/bild';
import { auswerten, lichtPruefen, STANDARD, WurfErkenner, type Einstellungen } from '../src/lib/wuerfel/erkennung';
import { szene, type Szene, type TestWuerfel } from './wuerfelbild';
import { kameraWechsel } from '../src/lib/wuerfel/kamera';

const ROT: [number, number, number] = [190, 35, 40];
const BLAU: [number, number, number] = [40, 70, 190];
const GELB: [number, number, number] = [220, 190, 40];

const leer = (s: Szene = {}) => mitteln([1, 2, 3, 4, 5].map((seed) => szene({ ...s, seed })));
const w = (x: number, y: number, farbe = ROT, extra: Partial<TestWuerfel> = {}): TestWuerfel => ({ x, y, r: 16, farbe, ...extra });

/** Fläche eines einzelnen Würfels einmessen, wie in der Einrichtung. */
function eingemessen(s: Szene = {}): Einstellungen {
  const hg = leer(s);
  const a = auswerten(szene({ ...s, seed: 11, wuerfel: [w(160, 120)] }), hg, STANDARD);
  expect(a.wuerfel).toHaveLength(1);
  return { ...STANDARD, wuerfelFlaeche: a.wuerfel[0]!.flaeche };
}

describe('Würfel finden', () => {
  it('leere Schale: nichts', () => {
    const a = auswerten(szene({ seed: 9 }), leer(), STANDARD);
    expect(a.wuerfel).toHaveLength(0);
    expect(a.randBeruehrt).toBe(false);
  });

  it('ein Würfel mit Schatten: genau einer, Rahmen ohne Schatten, Farbe stimmt', () => {
    const a = auswerten(szene({ seed: 9, wuerfel: [w(100, 90)] }), leer(), STANDARD);
    expect(a.wuerfel).toHaveLength(1);
    const x = a.wuerfel[0]!;
    // Sechseck mit Radius 16: 32 Pixel breit; der Schatten reicht weiter nach rechts unten.
    expect(x.rahmen.b * 320).toBeGreaterThan(28);
    expect(x.rahmen.b * 320).toBeLessThan(38);
    expect(x.mitte.x * 320).toBeCloseTo(100, -1);
    expect(x.farbe.r).toBeGreaterThan(130);
    expect(x.farbe.g).toBeLessThan(90);
  });

  it('drei getrennte Würfel, von links nach rechts sortiert', () => {
    const a = auswerten(szene({ seed: 9, wuerfel: [w(240, 60, GELB), w(60, 150, ROT), w(150, 110, BLAU)] }), leer(), STANDARD);
    expect(a.wuerfel.map((x) => Math.round(x.mitte.x * 320 / 10) * 10)).toEqual([60, 150, 240]);
    expect(a.wuerfel[1]!.farbe.b).toBeGreaterThan(a.wuerfel[1]!.farbe.r);
  });

  it('schwarzer Würfel auf grünem Filz und weißer Würfel auf hellem Filz', () => {
    const schwarz = auswerten(szene({ seed: 9, wuerfel: [w(100, 100, [22, 22, 24])] }), leer(), STANDARD);
    expect(schwarz.wuerfel).toHaveLength(1);
    const hell: Szene = { boden: [200, 182, 150] };
    const weiss = auswerten(szene({ ...hell, seed: 9, wuerfel: [w(100, 100, [245, 245, 240], { zahl: [30, 30, 30] })] }), leer(hell), STANDARD);
    expect(weiss.wuerfel).toHaveLength(1);
  });

  it('anderes Licht in der leeren Schale ergibt keine Würfel', () => {
    expect(auswerten(szene({ seed: 9, licht: 0.8 }), leer(), STANDARD).wuerfel).toHaveLength(0);
    expect(auswerten(szene({ seed: 9, licht: 1.2 }), leer(), STANDARD).wuerfel).toHaveLength(0);
  });

  it('eine Hand am Rand wird nicht als Würfel gezählt', () => {
    const a = auswerten(szene({ seed: 9, wuerfel: [w(150, 120)], hand: { x0: 0, y0: 80, x1: 70, y1: 140 } }), leer(), STANDARD);
    expect(a.randBeruehrt).toBe(true);
    expect(a.wuerfel).toHaveLength(1);
  });

  it('Schalenbereich: außerhalb liegt nichts', () => {
    const e = { ...STANDARD, bereich: { x: 0.25, y: 0.25, b: 0.5, h: 0.5 } };
    const a = auswerten(szene({ seed: 9, wuerfel: [w(30, 30), w(160, 120)] }), leer(), e);
    expect(a.wuerfel).toHaveLength(1);
  });

  it('Lichthinweis', () => {
    expect(lichtPruefen(szene({ licht: 0.3 }), STANDARD.bereich).hinweis).toBe('dunkel');
    expect(lichtPruefen(szene(), STANDARD.bereich).hinweis).toBe(null);
  });

  it('verkleinern behält die Farbe', () => {
    const k = verkleinern(szene({ breite: 640, hoehe: 480, rauschen: 0, boden: [10, 200, 30] }), 320);
    expect(k.breite).toBe(320);
    expect(k.hoehe).toBe(240);
    expect(k.daten[1]).toBeGreaterThan(180);
  });
});

describe('Würfel zählen', () => {
  it('zwei sich berührende Würfel werden als zwei gezählt', () => {
    const e = eingemessen();
    const a = auswerten(szene({ seed: 9, wuerfel: [w(140, 120), w(170, 124, ROT, { drehung: 0.4 })] }), leer(), e);
    expect(a.wuerfel).toHaveLength(2);
    expect(a.anzahlUnsicher).toBe(false);
    expect(a.wuerfel[0]!.mitte.x).toBeLessThan(a.wuerfel[1]!.mitte.x);
  });

  it('drei Würfel in einer Reihe, zwei davon berühren sich', () => {
    const e = eingemessen();
    const a = auswerten(szene({ seed: 9, wuerfel: [w(60, 120), w(170, 110), w(199, 118, ROT, { drehung: 0.3 })] }), leer(), e);
    expect(a.wuerfel).toHaveLength(3);
  });

  it('ein, zwei oder drei W20 gleichzeitig', () => {
    const e = eingemessen();
    const hg = leer();
    const lagen = [[w(80, 80)], [w(80, 80), w(220, 160)], [w(80, 80), w(220, 160), w(160, 60)]];
    expect(lagen.map((l) => auswerten(szene({ seed: 9, wuerfel: l }), hg, e).wuerfel.length)).toEqual([1, 2, 3]);
  });
});

describe('Wurf erkennen', () => {
  it('erkennt einen erneut geworfenen Würfel am gleichen Endpunkt als neuen Wurf', () => {
    const er = new WurfErkenner(leer(), eingemessen(), { ruheMs: 400 });
    const wuerfe: boolean[][] = [];
    let zeit = 0;
    const zeige = (s: Szene, n: number) => {
      for (let i = 0; i < n; i++) {
        const e = er.bild(szene({ seed: 100 + zeit, ...s }), zeit);
        if (e?.typ === 'wurf') wuerfe.push(e.auswertung.wuerfel.map((x) => x.liegtNoch));
        zeit += 100;
      }
    };
    zeige({}, 8);
    zeige({ wuerfel: [w(180, 130, ROT, { wert: 6 })] }, 10);
    for (let i = 0; i < 4; i++) zeige({ wuerfel: [w(60 + i * 20, 80 + i * 10, ROT, { wert: 20 })] }, 1);
    zeige({ wuerfel: [w(180, 130, ROT, { wert: 20 })] }, 10);
    expect(wuerfe).toEqual([[false], [false]]);
  });

  it('meldet einen Wurf erst, wenn die Würfel still liegen, und nur einmal', () => {
    const e = eingemessen();
    const hg = leer();
    const er = new WurfErkenner(hg, e, { ruheMs: 400 });
    const ereignisse: string[] = [];
    let t = 0;
    const zeige = (s: Szene, n: number) => {
      for (let i = 0; i < n; i++) {
        const x = er.bild(szene({ seed: 100 + t, ...s }), t);
        if (x) ereignisse.push(x.typ === 'wurf' ? `wurf:${x.auswertung.wuerfel.length}:${x.auswertung.wuerfel.filter((w) => w.liegtNoch).length}` : x.typ);
        t += 100;
      }
    };
    zeige({}, 8); // leere Schale
    expect(ereignisse).toEqual([]);
    // Würfel rollt durch die Schale.
    for (let i = 0; i < 5; i++) zeige({ wuerfel: [w(60 + i * 25, 80 + i * 10, ROT, { drehung: i })] }, 1);
    zeige({ wuerfel: [w(180, 130)] }, 10);
    expect(ereignisse).toEqual(['bewegung', 'wurf:1:0']);
    // Zweiter Würfel kommt dazu, der erste bleibt liegen.
    for (let i = 0; i < 4; i++) zeige({ wuerfel: [w(180, 130), w(50 + i * 20, 170, BLAU, { drehung: i })] }, 1);
    zeige({ wuerfel: [w(180, 130), w(120, 180, BLAU)] }, 10);
    expect(ereignisse.slice(2)).toEqual(['bewegung', 'wurf:2:1']);
    // Alles wird herausgenommen.
    zeige({ wuerfel: [w(180, 130)], hand: { x0: 0, y0: 100, x1: 190, y1: 150 } }, 8);
    zeige({}, 10);
    expect(ereignisse.slice(4)).toEqual(['bewegung', 'hand', 'leer']);
  });
});

it('verwirft Bildausschnitt und Würfelgröße beim Kameratausch auch bei gleicher Auflösung', () => {
  const settings = { ...STANDARD, geraetId: 'old', bereich: { x: 0.1, y: 0.1, b: 0.7, h: 0.7 }, wuerfelFlaeche: 0.02 };
  expect(kameraWechsel(settings, 'old')).toBe(settings);
  expect(kameraWechsel(settings, 'new')).toMatchObject({ geraetId: 'new', bereich: STANDARD.bereich, wuerfelFlaeche: null });
});
