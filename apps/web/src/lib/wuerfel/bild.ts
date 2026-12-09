/**
 * Bildverarbeitung für die Würfelkamera, ohne Bibliothek und ohne DOM, damit sie
 * im Browser wie in Tests gleich läuft. Gearbeitet wird auf kleinen Bildern
 * (etwa 320 Pixel breit); das reicht, um Würfel zu finden und zu zählen.
 */

/** RGBA-Bild wie ImageData. */
export interface Bild {
  breite: number;
  hoehe: number;
  daten: Uint8ClampedArray;
}

/** Rechteck relativ zum Bild (0 bis 1), damit es von der Auflösung unabhängig ist. */
export interface Bereich {
  x: number;
  y: number;
  b: number;
  h: number;
}

export const GANZES_BILD: Bereich = { x: 0, y: 0, b: 1, h: 1 };

/** Bereich in Pixeln, Ende exklusiv. */
export interface PixelBereich {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function inPixel(bereich: Bereich, breite: number, hoehe: number): PixelBereich {
  const x0 = Math.max(0, Math.min(breite - 1, Math.round(bereich.x * breite)));
  const y0 = Math.max(0, Math.min(hoehe - 1, Math.round(bereich.y * hoehe)));
  const x1 = Math.max(x0 + 1, Math.min(breite, Math.round((bereich.x + bereich.b) * breite)));
  const y1 = Math.max(y0 + 1, Math.min(hoehe, Math.round((bereich.y + bereich.h) * hoehe)));
  return { x0, y0, x1, y1 };
}

export const helligkeit = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Bild auf die Zielbreite verkleinern (Mittelwert je Block). */
export function verkleinern(bild: Bild, zielBreite: number): Bild {
  if (bild.breite <= zielBreite) return bild;
  const f = bild.breite / zielBreite;
  const breite = zielBreite;
  const hoehe = Math.max(1, Math.round(bild.hoehe / f));
  const daten = new Uint8ClampedArray(breite * hoehe * 4);
  for (let y = 0; y < hoehe; y++) {
    const sy0 = Math.floor(y * f), sy1 = Math.min(bild.hoehe, Math.max(sy0 + 1, Math.floor((y + 1) * f)));
    for (let x = 0; x < breite; x++) {
      const sx0 = Math.floor(x * f), sx1 = Math.min(bild.breite, Math.max(sx0 + 1, Math.floor((x + 1) * f)));
      let r = 0, g = 0, b = 0, n = 0;
      for (let sy = sy0; sy < sy1; sy++) {
        for (let sx = sx0; sx < sx1; sx++) {
          const i = (sy * bild.breite + sx) * 4;
          r += bild.daten[i]!;
          g += bild.daten[i + 1]!;
          b += bild.daten[i + 2]!;
          n++;
        }
      }
      const o = (y * breite + x) * 4;
      daten[o] = r / n;
      daten[o + 1] = g / n;
      daten[o + 2] = b / n;
      daten[o + 3] = 255;
    }
  }
  return { breite, hoehe, daten };
}

/** Mittelwert mehrerer gleich großer Bilder, etwa für die Aufnahme der leeren Schale. */
export function mitteln(bilder: Bild[]): Bild {
  const erstes = bilder[0];
  if (!erstes) throw new Error('Keine Bilder');
  const summe = new Float32Array(erstes.daten.length);
  for (const b of bilder) {
    if (b.breite !== erstes.breite || b.hoehe !== erstes.hoehe) throw new Error('Bilder unterschiedlich groß');
    for (let i = 0; i < summe.length; i++) summe[i]! += b.daten[i]!;
  }
  const daten = new Uint8ClampedArray(summe.length);
  for (let i = 0; i < summe.length; i++) daten[i] = summe[i]! / bilder.length;
  return { breite: erstes.breite, hoehe: erstes.hoehe, daten };
}

/** Hintergrund langsam an Lichtänderungen anpassen (nur wenn die Schale leer ist). */
export function angleichen(hintergrund: Bild, bild: Bild, anteil: number): Bild {
  const daten = new Uint8ClampedArray(hintergrund.daten.length);
  for (let i = 0; i < daten.length; i++) daten[i] = hintergrund.daten[i]! * (1 - anteil) + bild.daten[i]! * anteil;
  return { ...hintergrund, daten };
}

/**
 * Anteil der Pixel im Bereich, deren Farbe sich zwischen zwei Bildern deutlich
 * geändert hat (0 bis 1). Ein Anteil statt eines Mittelwerts, damit auch ein einzelner
 * kleiner Würfel als Bewegung zählt, Bildrauschen aber nicht.
 */
export function bewegung(a: Bild, b: Bild, bereich: PixelBereich, schwelle = 28): number {
  if (a.breite !== b.breite || a.hoehe !== b.hoehe) return 1;
  let geaendert = 0, n = 0;
  for (let y = bereich.y0; y < bereich.y1; y += 2) {
    for (let x = bereich.x0; x < bereich.x1; x += 2) {
      const i = (y * a.breite + x) * 4;
      const d = Math.max(Math.abs(a.daten[i]! - b.daten[i]!), Math.abs(a.daten[i + 1]! - b.daten[i + 1]!), Math.abs(a.daten[i + 2]! - b.daten[i + 2]!));
      if (d > schwelle) geaendert++;
      n++;
    }
  }
  return n ? geaendert / n : 0;
}

/** Durchschnittliche Helligkeit im Bereich, für den Lichthinweis. */
export function mittlereHelligkeit(bild: Bild, bereich: PixelBereich): number {
  let summe = 0, n = 0;
  for (let y = bereich.y0; y < bereich.y1; y += 2) {
    for (let x = bereich.x0; x < bereich.x1; x += 2) {
      const i = (y * bild.breite + x) * 4;
      summe += helligkeit(bild.daten[i]!, bild.daten[i + 1]!, bild.daten[i + 2]!);
      n++;
    }
  }
  return n ? summe / n : 0;
}

export interface MaskenOptionen {
  /** Wie stark ein Pixel in der Farbe vom Schalenboden abweichen muss (etwa 15 bis 60). */
  farbSchwelle: number;
}

/**
 * Vordergrundmaske: 1, wo etwas anderes als der leere Schalenboden zu sehen ist.
 * Schatten sind dunkler, haben aber die Farbe des Bodens; sie zählen nicht. Dafür wird
 * jedes Pixel mit dem passend abgedunkelten oder aufgehellten Hintergrund verglichen.
 * Sehr dunkle oder sehr helle Stellen (schwarze oder weiße Würfel) zählen immer.
 */
export function vordergrund(bild: Bild, hintergrund: Bild, bereich: PixelBereich, opt: MaskenOptionen): Uint8Array {
  const { breite } = bild;
  const maske = new Uint8Array(bild.breite * bild.hoehe);
  // Gesamthelligkeit ausgleichen (Automatik der Kamera, Wolken, Lampe).
  const verh: number[] = [];
  for (let y = bereich.y0; y < bereich.y1; y += 4) {
    for (let x = bereich.x0; x < bereich.x1; x += 4) {
      const i = (y * breite + x) * 4;
      const lb = helligkeit(hintergrund.daten[i]!, hintergrund.daten[i + 1]!, hintergrund.daten[i + 2]!);
      if (lb > 12) verh.push(helligkeit(bild.daten[i]!, bild.daten[i + 1]!, bild.daten[i + 2]!) / lb);
    }
  }
  verh.sort((a, b) => a - b);
  const gain = verh.length ? Math.min(2, Math.max(0.5, verh[Math.floor(verh.length / 2)]!)) : 1;
  const s2 = opt.farbSchwelle * opt.farbSchwelle;
  for (let y = bereich.y0; y < bereich.y1; y++) {
    for (let x = bereich.x0; x < bereich.x1; x++) {
      const p = y * breite + x;
      const i = p * 4;
      const r = bild.daten[i]!, g = bild.daten[i + 1]!, b = bild.daten[i + 2]!;
      const hr = hintergrund.daten[i]! * gain, hg = hintergrund.daten[i + 1]! * gain, hb = hintergrund.daten[i + 2]! * gain;
      const hh = hr * hr + hg * hg + hb * hb;
      // Bester Helligkeitsfaktor k, mit dem der Boden dieses Pixel erklären würde.
      const k = hh > 1 ? (r * hr + g * hg + b * hb) / hh : 1;
      if (k < 0.42 || k > 1.45) {
        maske[p] = 1;
        continue;
      }
      const kk = Math.min(1.1, Math.max(0.55, k));
      const dr = r - kk * hr, dg = g - kk * hg, db = b - kk * hb;
      if (dr * dr + dg * dg + db * db > s2) maske[p] = 1;
    }
  }
  return maske;
}

function erodieren(m: Uint8Array, breite: number, hoehe: number): Uint8Array {
  const o = new Uint8Array(m.length);
  for (let y = 1; y < hoehe - 1; y++) {
    for (let x = 1; x < breite - 1; x++) {
      const p = y * breite + x;
      if (m[p] && m[p - 1] && m[p + 1] && m[p - breite] && m[p + breite]) o[p] = 1;
    }
  }
  return o;
}

function dilatieren(m: Uint8Array, breite: number, hoehe: number): Uint8Array {
  const o = new Uint8Array(m.length);
  for (let y = 0; y < hoehe; y++) {
    for (let x = 0; x < breite; x++) {
      const p = y * breite + x;
      if (m[p] || (x > 0 && m[p - 1]) || (x < breite - 1 && m[p + 1]) || (y > 0 && m[p - breite]) || (y < hoehe - 1 && m[p + breite])) o[p] = 1;
    }
  }
  return o;
}

/** Löcher in der Maske füllen (Zahlen auf dem Würfel, Spiegelungen). */
function loecherFuellen(m: Uint8Array, breite: number, hoehe: number): Uint8Array {
  const aussen = new Uint8Array(m.length);
  const stapel: number[] = [];
  const rein = (p: number) => {
    if (!m[p] && !aussen[p]) {
      aussen[p] = 1;
      stapel.push(p);
    }
  };
  for (let x = 0; x < breite; x++) {
    rein(x);
    rein((hoehe - 1) * breite + x);
  }
  for (let y = 0; y < hoehe; y++) {
    rein(y * breite);
    rein(y * breite + breite - 1);
  }
  while (stapel.length) {
    const p = stapel.pop()!;
    const x = p % breite;
    if (x > 0) rein(p - 1);
    if (x < breite - 1) rein(p + 1);
    if (p >= breite) rein(p - breite);
    if (p < breite * (hoehe - 1)) rein(p + breite);
  }
  const o = new Uint8Array(m.length);
  for (let p = 0; p < m.length; p++) o[p] = aussen[p] ? 0 : 1;
  return o;
}

/** Rauschen entfernen, kleine Lücken schließen, Löcher füllen. */
export function maskeGlaetten(m: Uint8Array, breite: number, hoehe: number): Uint8Array {
  let o = dilatieren(erodieren(m, breite, hoehe), breite, hoehe);
  o = erodieren(dilatieren(o, breite, hoehe), breite, hoehe);
  return loecherFuellen(o, breite, hoehe);
}

export interface Komponente {
  pixel: Int32Array;
  flaeche: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Berührt den Rand des Schalenbereichs, etwa eine Hand, die hineingreift. */
  amRand: boolean;
}

/** Zusammenhängende Flächen der Maske (4er-Nachbarschaft). */
export function komponenten(m: Uint8Array, breite: number, hoehe: number, bereich: PixelBereich): Komponente[] {
  const besucht = new Uint8Array(m.length);
  const ergebnis: Komponente[] = [];
  const stapel: number[] = [];
  for (let y = bereich.y0; y < bereich.y1; y++) {
    for (let x = bereich.x0; x < bereich.x1; x++) {
      const start = y * breite + x;
      if (!m[start] || besucht[start]) continue;
      const pixel: number[] = [];
      let x0 = x, y0 = y, x1 = x, y1 = y, amRand = false;
      besucht[start] = 1;
      stapel.push(start);
      while (stapel.length) {
        const p = stapel.pop()!;
        pixel.push(p);
        const px = p % breite, py = (p - px) / breite;
        if (px < x0) x0 = px;
        if (px > x1) x1 = px;
        if (py < y0) y0 = py;
        if (py > y1) y1 = py;
        if (px <= bereich.x0 + 2 || px >= bereich.x1 - 3 || py <= bereich.y0 + 2 || py >= bereich.y1 - 3) amRand = true;
        const nachbarn = [px > bereich.x0 ? p - 1 : -1, px < bereich.x1 - 1 ? p + 1 : -1, py > bereich.y0 ? p - breite : -1, py < bereich.y1 - 1 ? p + breite : -1];
        for (const q of nachbarn) {
          if (q >= 0 && m[q] && !besucht[q]) {
            besucht[q] = 1;
            stapel.push(q);
          }
        }
      }
      ergebnis.push({ pixel: Int32Array.from(pixel), flaeche: pixel.length, x0, y0, x1: x1 + 1, y1: y1 + 1, amRand });
    }
  }
  void hoehe;
  return ergebnis;
}

/**
 * Eine Fläche, in der sich n Würfel berühren, in n Teile trennen (k-Means auf den
 * Pixelpositionen, Start mit weit auseinanderliegenden Punkten).
 */
export function aufteilen(k: Komponente, n: number, breite: number): Int32Array[] {
  if (n <= 1 || k.flaeche < n) return [k.pixel];
  const xs = new Float32Array(k.flaeche), ys = new Float32Array(k.flaeche);
  let mx = 0, my = 0;
  for (let i = 0; i < k.flaeche; i++) {
    const p = k.pixel[i]!;
    xs[i] = p % breite;
    ys[i] = (p - xs[i]!) / breite;
    mx += xs[i]!;
    my += ys[i]!;
  }
  mx /= k.flaeche;
  my /= k.flaeche;
  // Startpunkte: am weitesten vom Schwerpunkt, dann jeweils am weitesten von den bisherigen.
  const zx: number[] = [], zy: number[] = [];
  const weitester = (abstand: (i: number) => number) => {
    let best = 0, bestD = -1;
    for (let i = 0; i < k.flaeche; i++) {
      const d = abstand(i);
      if (d > bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  };
  const erster = weitester((i) => (xs[i]! - mx) ** 2 + (ys[i]! - my) ** 2);
  zx.push(xs[erster]!);
  zy.push(ys[erster]!);
  while (zx.length < n) {
    const i = weitester((j) => Math.min(...zx.map((x, c) => (xs[j]! - x) ** 2 + (ys[j]! - zy[c]!) ** 2)));
    zx.push(xs[i]!);
    zy.push(ys[i]!);
  }
  const zu = new Uint8Array(k.flaeche);
  for (let runde = 0; runde < 12; runde++) {
    const sx = new Float64Array(n), sy = new Float64Array(n), cnt = new Float64Array(n);
    for (let i = 0; i < k.flaeche; i++) {
      let best = 0, bestD = Infinity;
      for (let c = 0; c < n; c++) {
        const d = (xs[i]! - zx[c]!) ** 2 + (ys[i]! - zy[c]!) ** 2;
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      zu[i] = best;
      sx[best]! += xs[i]!;
      sy[best]! += ys[i]!;
      cnt[best]!++;
    }
    for (let c = 0; c < n; c++) {
      if (cnt[c]) {
        zx[c] = sx[c]! / cnt[c]!;
        zy[c] = sy[c]! / cnt[c]!;
      }
    }
  }
  const teile: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < k.flaeche; i++) teile[zu[i]!]!.push(k.pixel[i]!);
  return teile.filter((t) => t.length > 0).map((t) => Int32Array.from(t));
}

export interface Farbe {
  r: number;
  g: number;
  b: number;
}

/** Mittlere Farbe der inneren Pixel (Ränder und Kanten verfälschen sie). */
export function mittlereFarbe(bild: Bild, pixel: Int32Array, maske: Uint8Array): Farbe {
  const { breite } = bild;
  let r = 0, g = 0, b = 0, n = 0;
  const innen = (p: number) => maske[p - 1] && maske[p + 1] && maske[p - breite] && maske[p + breite];
  for (const p of pixel) {
    if (!innen(p)) continue;
    const i = p * 4;
    r += bild.daten[i]!;
    g += bild.daten[i + 1]!;
    b += bild.daten[i + 2]!;
    n++;
  }
  if (n === 0) {
    for (const p of pixel) {
      const i = p * 4;
      r += bild.daten[i]!;
      g += bild.daten[i + 1]!;
      b += bild.daten[i + 2]!;
      n++;
    }
  }
  return n ? { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) } : { r: 0, g: 0, b: 0 };
}
