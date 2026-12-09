import type { Bild } from '../src/lib/wuerfel/bild';

/**
 * Künstliche Bilder einer Würfelschale für Tests: Filzboden mit Rauschen, weiche
 * Schatten, Würfel als Sechseck (so sieht ein W20 von oben aus) mit hellerer
 * Oberseite und einer Zahl darauf.
 */

export interface TestWuerfel {
  x: number;
  y: number;
  /** Radius in Pixeln. */
  r: number;
  farbe: [number, number, number];
  drehung?: number;
  zahl?: [number, number, number];
  /** Zahl auf der Oberseite (sonst nur ein heller Fleck). 6 und 9 sind unterstrichen wie auf echten Würfeln. */
  wert?: number;
}

export interface Szene {
  breite?: number;
  hoehe?: number;
  boden?: [number, number, number];
  rauschen?: number;
  licht?: number;
  seed?: number;
  wuerfel?: TestWuerfel[];
  /** Rechteck in Pixeln, z. B. eine Hand, die vom Rand hereinragt. */
  hand?: { x0: number; y0: number; x1: number; y1: number };
}

// 5×7-Ziffern, wie eine einfache Würfelschrift.
const ZIFFERN: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
};

/** Liegt der Punkt (im gedrehten System des Würfels) auf einer Ziffer? */
function aufZahl(u: number, v: number, wert: number, r: number): boolean {
  const text = String(wert);
  const strich = wert === 6 || wert === 9;
  const c = r * 0.07;
  const breite = text.length * 6 - 1, hoehe = strich ? 9 : 7;
  const spalte = Math.floor(u / c + breite / 2), zeile = Math.floor(v / c + hoehe / 2);
  if (spalte < 0 || spalte >= breite || zeile < 0 || zeile >= hoehe) return false;
  if (zeile === 8) return true;
  if (zeile >= 7) return false;
  const z = Math.floor(spalte / 6), innen = spalte % 6;
  if (innen === 5) return false;
  return ZIFFERN[text[z]!]![zeile]![innen] === '1';
}

function zufall(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 10000) / 10000;
  };
}

function imSechseck(px: number, py: number, w: TestWuerfel): boolean {
  const d = w.drehung ?? 0;
  const dx = px - w.x, dy = py - w.y;
  // In das gedrehte System, dann Test gegen ein regelmäßiges Sechseck.
  const x = Math.abs(dx * Math.cos(-d) - dy * Math.sin(-d));
  const y = Math.abs(dx * Math.sin(-d) + dy * Math.cos(-d));
  const r = w.r;
  return y <= (Math.sqrt(3) / 2) * r && Math.sqrt(3) * x + y <= Math.sqrt(3) * r;
}

export function szene(s: Szene = {}): Bild {
  const breite = s.breite ?? 320, hoehe = s.hoehe ?? 240;
  const boden = s.boden ?? [34, 92, 58];
  const licht = s.licht ?? 1;
  const rnd = zufall(s.seed ?? 7);
  const rauschen = s.rauschen ?? 8;
  const daten = new Uint8ClampedArray(breite * hoehe * 4);
  const wuerfel = s.wuerfel ?? [];
  for (let y = 0; y < hoehe; y++) {
    for (let x = 0; x < breite; x++) {
      const i = (y * breite + x) * 4;
      // Leichter Lichtverlauf über die Schale, wie unter einer Lampe.
      let f = licht * (1.05 - 0.1 * (x / breite));
      for (const w of wuerfel) {
        const sx = w.x + w.r * 0.3, sy = w.y + w.r * 0.35;
        const d = Math.hypot(x - sx, y - sy) / (w.r * 1.15);
        if (d < 1.3) f *= 1 - 0.3 * Math.max(0, Math.min(1, 1.3 - d));
      }
      let r = boden[0] * f, g = boden[1] * f, b = boden[2] * f;
      for (const w of wuerfel) {
        if (!imSechseck(x, y, w)) continue;
        const innen = imSechseck(x, y, { ...w, r: w.r * 0.55 });
        const k = innen ? 1.12 : 0.88 + 0.1 * ((x - w.x) / w.r);
        [r, g, b] = [w.farbe[0] * k * licht, w.farbe[1] * k * licht, w.farbe[2] * k * licht];
        const zahl = w.zahl ?? [235, 235, 225];
        if (w.wert !== undefined) {
          const d = w.drehung ?? 0, dx = x - w.x, dy = y - w.y;
          const u = dx * Math.cos(-d) - dy * Math.sin(-d), v = dx * Math.sin(-d) + dy * Math.cos(-d);
          if (aufZahl(u, v, w.wert, w.r)) [r, g, b] = [zahl[0] * licht, zahl[1] * licht, zahl[2] * licht];
        } else if (Math.abs(x - w.x) < w.r * 0.18 && Math.abs(y - w.y) < w.r * 0.22 && (x + y) % 3 !== 0) [r, g, b] = zahl;
      }
      if (s.hand && x >= s.hand.x0 && x < s.hand.x1 && y >= s.hand.y0 && y < s.hand.y1) [r, g, b] = [214 * licht, 170 * licht, 140 * licht];
      const n = (rnd() - 0.5) * 2 * rauschen;
      daten[i] = r + n;
      daten[i + 1] = g + n;
      daten[i + 2] = b + n;
      daten[i + 3] = 255;
    }
  }
  return { breite, hoehe, daten };
}
