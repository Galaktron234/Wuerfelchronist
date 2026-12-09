import { helligkeit, type Bild } from './bild';

/**
 * Zahl auf der Oberseite eines Würfels ablesen, indem das Bild der Oberseite mit den
 * angelernten Seiten genau dieses Würfelsatzes verglichen wird (normierte Kreuzkorrelation).
 * Weil ein Würfel in jeder Drehung liegen kann, wird das Bild in vielen Drehungen geprüft.
 * Jede bestätigte oder korrigierte Seite wird als weiteres Muster gespeichert; so wird die
 * Erkennung mit jedem Spielabend besser.
 */

export type WuerfelArt = 'w4' | 'w6' | 'w8' | 'w10' | 'w12' | 'w20';

export const SEITEN: Record<WuerfelArt, number> = { w4: 4, w6: 6, w8: 8, w10: 10, w12: 12, w20: 20 };

/** Kantenlänge eines Musters in Pixeln. */
export const MUSTER_GROESSE = 32;
/** Höchstens so viele Muster je Seite; ältere fallen heraus. */
export const MUSTER_JE_SEITE = 4;

/** Welcher Anteil des Würfelradius die Zahl (bzw. die Augen) enthält. */
const ANTEIL: Record<WuerfelArt, number> = { w4: 0.5, w6: 0.72, w8: 0.5, w10: 0.5, w12: 0.55, w20: 0.5 };

export interface Muster {
  wert: number;
  daten: Float32Array;
}

/** Kreis-Maske des Musters: nur innerhalb des Kreises wird verglichen. */
const MASKE = (() => {
  const m: number[] = [];
  const n = MUSTER_GROESSE;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n * 2 - 1, v = (y + 0.5) / n * 2 - 1;
      if (u * u + v * v <= 1) m.push(y * n + x);
    }
  }
  return Int32Array.from(m);
})();

function grauBilinear(bild: Bild, x: number, y: number): number {
  const x0 = Math.max(0, Math.min(bild.breite - 2, Math.floor(x))), y0 = Math.max(0, Math.min(bild.hoehe - 2, Math.floor(y)));
  const fx = Math.max(0, Math.min(1, x - x0)), fy = Math.max(0, Math.min(1, y - y0));
  const g = (xx: number, yy: number) => {
    const i = (yy * bild.breite + xx) * 4;
    return helligkeit(bild.daten[i]!, bild.daten[i + 1]!, bild.daten[i + 2]!);
  };
  return g(x0, y0) * (1 - fx) * (1 - fy) + g(x0 + 1, y0) * fx * (1 - fy) + g(x0, y0 + 1) * (1 - fx) * fy + g(x0 + 1, y0 + 1) * fx * fy;
}

export interface Lage {
  /** Mittelpunkt relativ zum Bild. */
  mitte: { x: number; y: number };
  /** Fläche des Würfels als Anteil am Bild. */
  flaeche: number;
}

/** Radius des Musterkreises in Pixeln des (großen) Bildes. */
export function musterRadius(bild: Bild, lage: Lage, art: WuerfelArt): number {
  const rd = Math.sqrt((lage.flaeche * bild.breite * bild.hoehe) / Math.PI);
  return rd * ANTEIL[art];
}

/** Oberseite als normiertes Graustufenmuster, gedreht um `winkel` und verschoben um (dx, dy) Pixel. */
export function musterAus(bild: Bild, lage: Lage, art: WuerfelArt, winkel = 0, dx = 0, dy = 0): Float32Array {
  const n = MUSTER_GROESSE;
  const r = musterRadius(bild, lage, art);
  const cx = lage.mitte.x * bild.breite + dx, cy = lage.mitte.y * bild.hoehe + dy;
  const c = Math.cos(winkel), s = Math.sin(winkel);
  const daten = new Float32Array(n * n);
  const werte = new Float32Array(MASKE.length);
  MASKE.forEach((p, i) => {
    const x = p % n, y = (p - x) / n;
    const u = ((x + 0.5) / n * 2 - 1) * r, v = ((y + 0.5) / n * 2 - 1) * r;
    werte[i] = grauBilinear(bild, cx + c * u - s * v, cy + s * u + c * v);
  });
  // „Tinte“: Abweichung vom typischen Ton der Fläche. So zählt vor allem die Zahl (hell auf
  // dunkel wie dunkel auf hell), kaum Schattierung und Kanten, die alle Seiten gemeinsam haben.
  const sortiert = Float32Array.from(werte).sort();
  const median = sortiert[Math.floor(sortiert.length / 2)]!;
  let summe = 0;
  MASKE.forEach((p, i) => {
    const t = Math.abs(werte[i]! - median);
    daten[p] = t;
    summe += t;
  });
  const mittel = summe / MASKE.length;
  let q = 0;
  for (const p of MASKE) {
    daten[p]! -= mittel;
    q += daten[p]! * daten[p]!;
  }
  const sd = Math.sqrt(q / MASKE.length) || 1;
  for (const p of MASKE) daten[p]! /= sd;
  return daten;
}

function korrelation(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (const p of MASKE) s += a[p]! * b[p]!;
  return s / MASKE.length;
}

export interface Lesung {
  /** Wert mit der besten Übereinstimmung oder null, wenn noch nichts angelernt ist. */
  wert: number | null;
  /** Übereinstimmung des besten Werts (−1 bis 1). */
  guete: number;
  /** Abstand zum zweitbesten Wert. */
  abstand: number;
  sicher: boolean;
}

const WINKEL = 40;

/** Alle Drehungen (und kleine Verschiebungen) des Bildes einmal berechnen. */
export function drehungen(bild: Bild, lage: Lage, art: WuerfelArt): Float32Array[] {
  const r = musterRadius(bild, lage, art);
  const d = Math.max(1, r * 0.08);
  const ergebnis: Float32Array[] = [];
  for (const [dx, dy] of [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d]] as const) {
    for (let i = 0; i < WINKEL; i++) ergebnis.push(musterAus(bild, lage, art, (i / WINKEL) * Math.PI * 2, dx, dy));
  }
  return ergebnis;
}

export const SCHWELLE = { guete: 0.75, abstand: 0.04 };

/**
 * Wert ablesen: bestes Muster über alle Drehungen. Sicher ist ein Wert nur, wenn alle
 * Seiten des Würfels angelernt sind; sonst könnte eine unbekannte Seite einer bekannten
 * ähneln.
 */
export function lesen(gedreht: Float32Array[], muster: Muster[], seiten: number): Lesung {
  if (muster.length === 0) return { wert: null, guete: 0, abstand: 0, sicher: false };
  const best = new Map<number, number>();
  for (const m of muster) {
    let b = -1;
    for (const q of gedreht) {
      const k = korrelation(q, m.daten);
      if (k > b) b = k;
    }
    if (b > (best.get(m.wert) ?? -2)) best.set(m.wert, b);
  }
  const sortiert = [...best.entries()].sort((a, b) => b[1] - a[1]);
  const [wert, guete] = sortiert[0]!;
  const zweiter = sortiert[1]?.[1] ?? -1;
  const abstand = guete - zweiter;
  const vollstaendig = bekannteWerte(muster).size >= seiten;
  return { wert, guete, abstand, sicher: vollstaendig && guete >= SCHWELLE.guete && abstand >= SCHWELLE.abstand };
}

/** Neues Muster für einen Wert aufnehmen; je Wert bleiben die neuesten erhalten. */
export function anlernen(muster: Muster[], wert: number, daten: Float32Array): Muster[] {
  const gleich = muster.filter((m) => m.wert === wert);
  const rest = muster.filter((m) => m.wert !== wert);
  return [...rest, ...gleich.slice(-(MUSTER_JE_SEITE - 1)), { wert, daten }];
}

/** Welche Werte schon angelernt sind. */
export function bekannteWerte(muster: Muster[]): Set<number> {
  return new Set(muster.map((m) => m.wert));
}
