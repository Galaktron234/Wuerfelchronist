import type { Farbe } from './bild';

/**
 * Farben im Lab-Farbraum vergleichen: Abstände entsprechen dort ungefähr dem, was
 * das Auge als Unterschied sieht. Gemessen wird jede Farbe unter eurem Licht, beim
 * Anlernen; verglichen wird mit diesen Messungen, nicht mit Namen wie „rot“.
 */

export interface Lab {
  l: number;
  a: number;
  b: number;
}

const linear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);

export function zuLab({ r, g, b }: Farbe): Lab {
  const R = linear(r), G = linear(g), B = linear(b);
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const fx = f(x), fy = f(y), fz = f(z);
  return { l: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

/** Farbabstand (CIE76). Unter etwa 10 wirken zwei Farben gleich, über 25 klar verschieden. */
export function farbAbstand(x: Lab, y: Lab): number {
  // Helligkeit zählt weniger: Licht und Schatten ändern sie stärker als den Farbton.
  return Math.hypot((x.l - y.l) * 0.6, x.a - y.a, x.b - y.b);
}

/** Laufender Mittelwert über Messungen. */
export function mittelLab(alt: Lab | null, n: number, neu: Lab): Lab {
  if (!alt || n <= 0) return neu;
  const k = Math.min(n, 30);
  return { l: (alt.l * k + neu.l) / (k + 1), a: (alt.a * k + neu.a) / (k + 1), b: (alt.b * k + neu.b) / (k + 1) };
}

export function labZuCss(x: Lab): string {
  // Zurück nach sRGB für die Anzeige.
  const fy = (x.l + 16) / 116, fx = fy + x.a / 500, fz = fy - x.b / 200;
  const inv = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
  const X = inv(fx) * 0.95047, Y = inv(fy), Z = inv(fz) * 1.08883;
  const R = 3.2406 * X - 1.5372 * Y - 0.4986 * Z, G = -0.9689 * X + 1.8758 * Y + 0.0415 * Z, B = 0.0557 * X - 0.204 * Y + 1.057 * Z;
  const g = (v: number) => Math.round(255 * Math.max(0, Math.min(1, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)));
  return `rgb(${g(R)}, ${g(G)}, ${g(B)})`;
}
