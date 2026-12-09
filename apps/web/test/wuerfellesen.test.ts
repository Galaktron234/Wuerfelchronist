import { describe, expect, it } from 'vitest';
import { mitteln, verkleinern, type Bild } from '../src/lib/wuerfel/bild';
import { auswerten, STANDARD, type Einstellungen, type GefundenerWuerfel } from '../src/lib/wuerfel/erkennung';
import { drehungen, lesen, musterAus, type Muster } from '../src/lib/wuerfel/lesen';
import { aehnlichePaare, messungUebernehmen, neuerSatz, zuordnen, type WuerfelSatz } from '../src/lib/wuerfel/saetze';
import { szene, type Szene, type TestWuerfel } from './wuerfelbild';

/** Große Bilder wie von einer 720p-Kamera; erkannt wird auf der verkleinerten Fassung. */
const GROSS: Szene = { breite: 960, hoehe: 720 };
const ROT: [number, number, number] = [180, 30, 38];
const BLAU: [number, number, number] = [38, 62, 175];
const GELB: [number, number, number] = [215, 185, 40];
const ORANGEROT: [number, number, number] = [188, 40, 34];

const leerGross = mitteln([1, 2, 3].map((seed) => verkleinern(szene({ ...GROSS, seed }), 320)));

function zufall(seed: number) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
}

/** Einen Wurf aufnehmen und auswerten: Würfel in der kleinen Fassung, Bild in voller Größe. */
function wurf(wuerfel: TestWuerfel[], seed: number, e: Einstellungen = STANDARD): { gross: Bild; gefunden: GefundenerWuerfel[] } {
  const gross = szene({ ...GROSS, seed, wuerfel });
  const a = auswerten(verkleinern(gross, 320), leerGross, e);
  return { gross, gefunden: a.wuerfel };
}

describe('Zahl ablesen', { timeout: 20_000 }, () => {
  const rnd = zufall(42);
  const lage = () => ({ x: 200 + rnd() * 560, y: 180 + rnd() * 360, drehung: rnd() * Math.PI * 2 });
  let muster: Muster[] = [];
  // Anlernen: jede Seite zweimal in zufälliger Lage, wie beim Anlernen am Tisch.
  for (let runde = 0; runde < 2; runde++) {
    for (let wert = 1; wert <= 20; wert++) {
      const { gross, gefunden } = wurf([{ ...lage(), r: 48, farbe: ROT, wert }], 100 + runde * 20 + wert);
      const w = gefunden[0]!;
      muster = [...muster, { wert, daten: musterAus(gross, w, 'w20') }];
    }
  }

  it('liest angelernte Seiten in neuen Lagen sicher', { timeout: 30_000 }, () => {
    let richtig = 0, sicher = 0, sicherFalsch = 0;
    const n = 40;
    for (let i = 0; i < n; i++) {
      const wert = 1 + Math.floor(rnd() * 20);
      const { gross, gefunden } = wurf([{ ...lage(), r: 48, farbe: ROT, wert }], 500 + i);
      const l = lesen(drehungen(gross, gefunden[0]!, 'w20'), muster, 20);
      if (l.wert === wert) richtig++;
      if (l.sicher) {
        sicher++;
        if (l.wert !== wert) sicherFalsch++;
      }
    }
    expect(richtig / n).toBeGreaterThanOrEqual(0.95);
    expect(sicherFalsch).toBe(0);
    expect(sicher / n).toBeGreaterThanOrEqual(0.8);
  });

  it('unterscheidet 6 und 9 (unterstrichen)', () => {
    for (const wert of [6, 9, 6, 9]) {
      const { gross, gefunden } = wurf([{ ...lage(), r: 48, farbe: ROT, wert }], 900 + wert + rnd() * 1000);
      expect(lesen(drehungen(gross, gefunden[0]!, 'w20'), muster, 20).wert).toBe(wert);
    }
  });

  it('eine nie angelernte Seite gilt nicht als sicher', () => {
    const nurUnten = muster.filter((m) => m.wert <= 10);
    let sicher = 0;
    for (const wert of [11, 14, 17, 18, 20]) {
      const { gross, gefunden } = wurf([{ ...lage(), r: 48, farbe: ROT, wert }], 1200 + wert);
      if (lesen(drehungen(gross, gefunden[0]!, 'w20'), nurUnten, 20).sicher) sicher++;
    }
    expect(sicher).toBeLessThanOrEqual(1);
  });

  it('ohne Muster gibt es keinen Wert', () => {
    const { gross, gefunden } = wurf([{ ...lage(), r: 48, farbe: ROT, wert: 3 }], 77);
    expect(lesen(drehungen(gross, gefunden[0]!, 'w20'), [], 20)).toMatchObject({ wert: null, sicher: false });
  });
});

describe('Zuordnung per Farbe', () => {
  const messen = (s: WuerfelSatz, farbe: [number, number, number], seeds: number[]) => {
    for (const seed of seeds) {
      const { gefunden } = wurf([{ x: 300 + seed * 7, y: 300, r: 48, farbe, wert: 1 + (seed % 20) }], seed);
      s = messungUebernehmen(s, gefunden[0]!, null, null);
    }
    return s;
  };
  const mira = messen(neuerSatz({ spieler: 'Mira', heldId: null, art: 'w20', anzahl: 3, bezeichnung: 'rot' }), ROT, [1, 2, 3]);
  const bobby = messen(neuerSatz({ spieler: 'Bobby', heldId: null, art: 'w20', anzahl: 3, bezeichnung: 'blau' }), BLAU, [4, 5, 6]);
  const lia = messen(neuerSatz({ spieler: 'Lia', heldId: null, art: 'w20', anzahl: 1, bezeichnung: 'gelb' }), GELB, [7, 8, 9]);
  const saetze = [mira, bobby, lia];

  it('ordnet gemischte Würfel in der Schale richtig zu', () => {
    const { gefunden } = wurf([
      { x: 220, y: 300, r: 48, farbe: BLAU, wert: 4, drehung: 1 },
      { x: 480, y: 220, r: 48, farbe: ROT, wert: 12, drehung: 2 },
      { x: 700, y: 480, r: 48, farbe: GELB, wert: 7 },
      { x: 560, y: 520, r: 48, farbe: ROT, wert: 19, drehung: 0.5 },
    ], 33);
    const z = gefunden.map((w) => zuordnen(w, saetze));
    expect(z.map((x) => saetze.find((s) => s.id === x.satzId)?.spieler)).toEqual(['Bobby', 'Mira', 'Mira', 'Lia']);
    expect(z.every((x) => x.sicher)).toBe(true);
  });

  it('ein fremder Würfel gehört niemandem', () => {
    const { gefunden } = wurf([{ x: 400, y: 300, r: 48, farbe: [240, 240, 240], wert: 5, zahl: [20, 20, 20] }], 44);
    expect(zuordnen(gefunden[0]!, saetze).satzId).toBe(null);
  });

  it('warnt vor zu ähnlichen Farben, aber nicht bei gleichem Spieler', () => {
    const tom = messen(neuerSatz({ spieler: 'Tom', heldId: null, art: 'w20', anzahl: 3, bezeichnung: 'orangerot' }), ORANGEROT, [10, 11, 12]);
    const paare = aehnlichePaare([...saetze, tom]);
    expect(paare.map(([a, b]) => [a.spieler, b.spieler])).toEqual([['Mira', 'Tom']]);
    const { gefunden } = wurf([{ x: 400, y: 300, r: 48, farbe: ROT, wert: 5 }], 55);
    expect(zuordnen(gefunden[0]!, [...saetze, tom]).sicher).toBe(false);
    expect(aehnlichePaare([mira, { ...tom, spieler: 'Mira' }])).toEqual([]);
  });
});
