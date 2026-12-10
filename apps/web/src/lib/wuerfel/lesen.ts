import { helligkeit, type Bereich, type Bild } from './bild';

/**
 * Zahl auf der Oberseite eines Würfels ablesen, indem das Bild der Oberseite mit den
 * angelernten Seiten genau dieses Würfelsatzes verglichen wird (normierte Kreuzkorrelation).
 * Weil ein Würfel in jeder Drehung liegen kann, wird das Bild in vielen Drehungen geprüft.
 * Jede bestätigte oder korrigierte Seite wird als weiteres Muster gespeichert; so wird die
 * Erkennung mit jedem Spielabend besser.
 */

// Würfelarten und Wertebereiche sind auch Bestandteil des globalen Merkmalsformats.
export { WUERFEL_ARTEN, SEITEN, WERTE, type WuerfelArt } from '@wuerfelchronist/shared';
import { WERTE, quantisiereWuerfelMerkmal, type WuerfelArt } from '@wuerfelchronist/shared';

/** Zahlenargumente bleiben für ältere Aufrufer erhalten; Zehnerwürfel benötigen ihre Art. */
export function gueltigeSeiten(art: WuerfelArt | number): readonly number[] {
  if (typeof art === 'string') return WERTE[art] ?? [];
  return Number.isInteger(art) && art >= 1 && art <= 100 ? Array.from({ length: art }, (_, i) => i + 1) : [];
}

/** Kantenlänge eines Musters in Pixeln. */
export const MUSTER_GROESSE = 32;
/** Höchstens so viele Muster je Seite; ältere fallen heraus. */
export const MUSTER_JE_SEITE = 4;

/** W4-Beschriftungen können an Kanten/Spitze liegen; dort die ganze Silhouette lernen. */
const ANTEIL: Record<WuerfelArt, number> = { w4: 1.4, w6: 0.72, w8: 0.5, w10: 0.5, w10z: 0.5, w12: 0.55, w20: 0.5 };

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
  rahmen?: Bereich;
  silhouette?: { breite: number; hoehe: number; daten: Uint8Array };
}

/** Die bereits erkannte Würfelsilhouette blendet Hintergrund und die äußere Kante aus. */
function innen(lage: Lage, bild: Bild, x: number, y: number): boolean {
  const { rahmen: r, silhouette: s } = lage;
  if (!r || !s) return true;
  const sx = Math.floor((x / bild.breite - r.x) / r.b * s.breite);
  const sy = Math.floor((y / bild.hoehe - r.y) / r.h * s.hoehe);
  if (sx < 1 || sy < 1 || sx >= s.breite - 1 || sy >= s.hoehe - 1) return false;
  // Ein Pixel Abstand vermeidet, dass Bildinterpolation den Hintergrund wieder einmischt.
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (s.daten[(sy + dy) * s.breite + sx + dx] !== 1) return false;
  }
  return true;
}

/** Radius des Musterkreises in Pixeln des (großen) Bildes. */
export function musterRadius(bild: Bild, lage: Lage, art: WuerfelArt): number {
  const rd = Math.sqrt((lage.flaeche * bild.breite * bild.hoehe) / Math.PI);
  return rd * ANTEIL[art];
}

/** Oberseite als normiertes Graustufenmuster, gedreht um `winkel` und verschoben um (dx, dy) Pixel. */
export function musterAus(bild: Bild, lage: Lage, art: WuerfelArt, winkel = 0, dx = 0, dy = 0, isoliert = false): Float32Array {
  const n = MUSTER_GROESSE;
  const r = musterRadius(bild, lage, art);
  const cx = lage.mitte.x * bild.breite + dx, cy = lage.mitte.y * bild.hoehe + dy;
  const c = Math.cos(winkel), s = Math.sin(winkel);
  const daten = new Float32Array(n * n);
  const werte = new Float32Array(MASKE.length);
  const aktiv = new Uint8Array(MASKE.length);
  MASKE.forEach((p, i) => {
    const x = p % n, y = (p - x) / n;
    const u = ((x + 0.5) / n * 2 - 1) * r, v = ((y + 0.5) / n * 2 - 1) * r;
    const px = cx + c * u - s * v, py = cy + s * u + c * v;
    if ((isoliert || art === 'w4') && !innen(lage, bild, px, py)) return;
    aktiv[i] = 1;
    werte[i] = grauBilinear(bild, px, py);
  });
  // „Tinte“: Abweichung vom typischen Ton der Fläche. So zählt vor allem die Zahl (hell auf
  // dunkel wie dunkel auf hell), kaum Schattierung und Kanten, die alle Seiten gemeinsam haben.
  const sortiert = werte.filter((_, i) => aktiv[i]).sort();
  if (!sortiert.length) return daten;
  if (isoliert) {
    // Do not turn low-light noise or a tiny foreground fragment into a shared template.
    const minimum = art === 'w4' ? 0.2 : 0.6;
    if (sortiert.length < MASKE.length * minimum ||
      sortiert[Math.floor((sortiert.length - 1) * 0.95)]! - sortiert[Math.floor((sortiert.length - 1) * 0.05)]! < 18) return daten;
  }
  const median = sortiert[Math.floor(sortiert.length / 2)]!;
  let summe = 0;
  MASKE.forEach((p, i) => {
    if (!aktiv[i]) return;
    const t = Math.abs(werte[i]! - median);
    daten[p] = t;
    summe += t;
  });
  const mittel = summe / sortiert.length;
  let q = 0;
  MASKE.forEach((p, i) => {
    if (!aktiv[i]) return;
    daten[p]! -= mittel;
    q += daten[p]! * daten[p]!;
  });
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
export function lesen(gedreht: Float32Array[], muster: Muster[], art: WuerfelArt | number): Lesung {
  const erlaubt = gueltigeSeiten(art);
  const gueltig = muster.filter((m) => erlaubt.includes(m.wert) && musterGueltig(m.daten));
  const bilder = gedreht.filter(musterGueltig);
  if (!gueltig.length || !bilder.length) return { wert: null, guete: 0, abstand: 0, sicher: false };
  const best = new Map<number, number>();
  for (const m of gueltig) {
    let b = -1;
    for (const q of bilder) {
      const k = korrelation(q, m.daten);
      if (k > b) b = k;
    }
    if (b > (best.get(m.wert) ?? -2)) best.set(m.wert, b);
  }
  const sortiert = [...best.entries()].sort((a, b) => b[1] - a[1]);
  const [wert, guete] = sortiert[0]!;
  const zweiter = sortiert[1]?.[1] ?? -1;
  const abstand = guete - zweiter;
  const vollstaendig = erlaubt.every((w) => best.has(w));
  return { wert, guete, abstand, sicher: vollstaendig && guete >= SCHWELLE.guete && abstand >= SCHWELLE.abstand };
}

/** Neues Muster für einen Wert aufnehmen; je Wert bleiben die neuesten erhalten. */
export function anlernen(muster: Muster[], wert: number, daten: Float32Array, art?: WuerfelArt): Muster[] {
  if (!Number.isInteger(wert) || wert < 0 || wert > 100 || (art && !gueltigeSeiten(art).includes(wert)))
    throw new RangeError('Ungültiger Würfelwert zum Anlernen.');
  if (!musterGueltig(daten)) throw new RangeError('Das Würfelbild enthält kein gültiges Muster.');
  const gleich = muster.filter((m) => m.wert === wert);
  const rest = muster.filter((m) => m.wert !== wert);
  return [...rest, ...gleich.slice(-(MUSTER_JE_SEITE - 1)), { wert, daten: new Float32Array(daten) }];
}

/** Welche Werte schon angelernt sind. */
export function bekannteWerte(muster: Muster[], art?: WuerfelArt | number): Set<number> {
  const erlaubt = art === undefined ? null : gueltigeSeiten(art);
  return new Set(muster.filter((m) => Number.isInteger(m.wert) && m.wert >= 0 && m.wert <= 100
    && (!erlaubt || erlaubt.includes(m.wert)) && musterGueltig(m.daten)).map((m) => m.wert));
}

function musterGueltig(daten: Float32Array): boolean {
  return daten?.length === MUSTER_GROESSE * MUSTER_GROESSE && daten.every(Number.isFinite);
}

/** Nur die erodierte Vordergrundsilhouette verwenden, niemals den Schalenhintergrund. */
export function globalesMerkmal(bild: Bild, lage: Lage, art: WuerfelArt, winkel = 0): number[] | null {
  if (!lage.rahmen || !lage.silhouette || lage.silhouette.breite < 5 || lage.silhouette.hoehe < 5) return null;
  return quantisiereWuerfelMerkmal(musterAus(bild, lage, art, winkel, 0, 0, true));
}

export function globaleDrehungen(bild: Bild, lage: Lage, art: WuerfelArt): number[][] {
  const result: number[][] = [];
  // Fewer rotations and a fourfold smaller descriptor than the personal matching path.
  for (let i = 0; i < 40; i++) {
    const m = globalesMerkmal(bild, lage, art, i * Math.PI * 2 / 40);
    if (m) result.push(m);
  }
  return result;
}
