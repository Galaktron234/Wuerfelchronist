import {
  angleichen, aufteilen, bewegung, inPixel, komponenten, maskeGlaetten, mittlereFarbe, mittlereHelligkeit, vordergrund,
  type Bereich, type Bild, type Farbe, type PixelBereich,
} from './bild';

/**
 * Würfel in der Schale finden und zählen. Grundlage ist ein Bild der leeren Schale:
 * Alles, was sich davon abhebt, ist ein Würfel (oder eine Hand). Die Größe eines
 * einzelnen Würfels wird einmal eingemessen; daraus ergibt sich, wie viele Würfel
 * in einer Fläche liegen, wenn sie sich berühren.
 */

export interface Einstellungen {
  /** Schalenbereich relativ zum Bild. */
  bereich: Bereich;
  /** Wie stark sich ein Würfel vom Boden abheben muss (15 bis 60, Standard 30). */
  farbSchwelle: number;
  /** Fläche eines einzelnen Würfels als Anteil am Bild (eingemessen), sonst null. */
  wuerfelFlaeche: number | null;
  /** Zusätzliche eingemessene Größen, z. B. W4 und W12 neben einem W20. */
  wuerfelFlaechen?: number[];
}

export const STANDARD: Einstellungen = { bereich: { x: 0, y: 0, b: 1, h: 1 }, farbSchwelle: 30, wuerfelFlaeche: null };

export interface GefundenerWuerfel {
  /** Rahmen relativ zum Bild. */
  rahmen: Bereich;
  /** Mittelpunkt relativ zum Bild. */
  mitte: { x: number; y: number };
  farbe: Farbe;
  /** Fläche als Anteil am Bild. */
  flaeche: number;
  /** Lag schon beim letzten Stillstand an derselben Stelle (nicht neu gewürfelt). */
  liegtNoch: boolean;
  /** Vordergrund innerhalb des Rahmens; nur im Arbeitsspeicher für randbeschriftete W4. */
  silhouette?: { breite: number; hoehe: number; daten: Uint8Array };
}

export interface Auswertung {
  wuerfel: GefundenerWuerfel[];
  /** Die Anzahl ist nicht eindeutig (Fläche passt schlecht zur Würfelgröße). */
  anzahlUnsicher: boolean;
  /** Etwas ragt über den Rand des Schalenbereichs, vermutlich eine Hand. */
  randBeruehrt: boolean;
}

/** Würfel in einem ruhigen Bild finden. */
export function auswerten(bild: Bild, hintergrund: Bild, e: Einstellungen): Auswertung {
  const { breite, hoehe } = bild;
  const px = inPixel(e.bereich, breite, hoehe);
  const roh = vordergrund(bild, hintergrund, px, { farbSchwelle: e.farbSchwelle });
  const maske = maskeGlaetten(roh, breite, hoehe);
  const gesamt = breite * hoehe;
  const groessen = [...new Set([e.wuerfelFlaeche, ...(e.wuerfelFlaechen ?? [])]
    .filter((f): f is number => typeof f === 'number' && Number.isFinite(f) && f > 0 && f <= 1))].map((f) => f * gesamt);
  const einzel = groessen[0] ?? null;
  // Kleinste sinnvolle Fläche: ein Viertel eines Würfels, ohne Einmessung ein paar Pixel.
  const minimum = groessen.length ? Math.min(...groessen) * 0.25 : Math.max(12, gesamt * 0.0004);
  let anzahlUnsicher = false;
  let randBeruehrt = false;
  const wuerfel: GefundenerWuerfel[] = [];
  for (const k of komponenten(maske, breite, hoehe, px)) {
    if (k.flaeche < minimum) continue;
    if (k.amRand) {
      randBeruehrt = true;
      continue;
    }
    let n = 1;
    if (groessen.length > 1) {
      // Ein großer einzelner W12 darf nicht automatisch als zwei kleinere W20
      // zerlegt werden. Flächen allein können große Einzelwürfel und anliegende
      // kleine Würfel nicht immer unterscheiden: solche Fälle bleiben unsicher.
      const kandidaten = groessen.map((flaeche) => {
        const anzahl = Math.max(1, Math.round(k.flaeche / flaeche));
        return { anzahl, fehler: Math.abs(k.flaeche / (flaeche * anzahl) - 1) };
      }).sort((a, b) => a.fehler - b.fehler || a.anzahl - b.anzahl);
      const passendEinzeln = kandidaten.filter((c) => c.anzahl === 1 && c.fehler <= 0.25);
      const passend = passendEinzeln[0] ?? kandidaten[0]!;
      n = passend.anzahl;
      if (passend.fehler > 0.25 || kandidaten.some((c) => c.anzahl !== n && c.fehler <= 0.25)) anzahlUnsicher = true;
    } else if (einzel) {
      const verh = k.flaeche / einzel;
      n = Math.max(1, Math.round(verh));
      // Zwischen zwei ganzen Zahlen: Zählung unsicher, der SL soll draufschauen.
      if (Math.abs(verh - n) > 0.3 || verh < 0.55) anzahlUnsicher = true;
    }
    for (const teil of aufteilen(k, n, breite)) {
      let x0 = breite, y0 = hoehe, x1 = 0, y1 = 0, sx = 0, sy = 0;
      for (const p of teil) {
        const x = p % breite, y = (p - x) / breite;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        sx += x;
        sy += y;
      }
      const rb = x1 + 1 - x0, rh = y1 + 1 - y0;
      const silhouette = { breite: rb, hoehe: rh, daten: new Uint8Array(rb * rh) };
      for (const p of teil) {
        const x = p % breite, y = (p - x) / breite;
        silhouette.daten[(y - y0) * rb + x - x0] = 1;
      }
      wuerfel.push({
        rahmen: { x: x0 / breite, y: y0 / hoehe, b: (x1 + 1 - x0) / breite, h: (y1 + 1 - y0) / hoehe },
        mitte: { x: (sx / teil.length + 0.5) / breite, y: (sy / teil.length + 0.5) / hoehe },
        farbe: mittlereFarbe(bild, teil, maske),
        flaeche: teil.length / gesamt,
        liegtNoch: false,
        silhouette,
      });
    }
  }
  // Von links nach rechts (aus Sicht der Kamera), bei gleicher Höhe zählt die Spalte.
  wuerfel.sort((a, b) => a.mitte.x - b.mitte.x || a.mitte.y - b.mitte.y);
  return { wuerfel, anzahlUnsicher, randBeruehrt };
}

export type Lichthinweis = 'dunkel' | 'hell' | null;

export function lichtPruefen(bild: Bild, bereich: Bereich): { helligkeit: number; hinweis: Lichthinweis } {
  const h = mittlereHelligkeit(bild, inPixel(bereich, bild.breite, bild.hoehe));
  return { helligkeit: h, hinweis: h < 45 ? 'dunkel' : h > 225 ? 'hell' : null };
}

export type Ereignis =
  | { typ: 'bewegung' }
  | { typ: 'wurf'; auswertung: Auswertung }
  | { typ: 'leer' }
  | { typ: 'hand' };

export interface ErkennerOptionen {
  /** So lange muss das Bild ruhig sein, bis ein Wurf ausgewertet wird. */
  ruheMs: number;
  /** Ab diesem Anteil geänderter Pixel je Bild gilt es als Bewegung. */
  bewegungsSchwelle: number;
}

const OPTIONEN: ErkennerOptionen = { ruheMs: 500, bewegungsSchwelle: 0.003 };

/**
 * Beobachtet die Schale Bild für Bild. Ein Wurf ist fertig, wenn sich nach einer
 * Bewegung eine Weile nichts mehr rührt. Erst dann wird ausgewertet; rollende Würfel
 * zählen so nicht doppelt. Liegt danach dasselbe in der Schale wie vorher (nur ein
 * Wackeln), gibt es kein neues Ereignis.
 */
export class WurfErkenner {
  private vorher: Bild | null = null;
  private bewegt = true;
  private ruhigSeit = 0;
  private letzte: Auswertung | null = null;
  /** Alte Würfel, deren Bildbereich seit dem letzten Wurf tatsächlich verändert wurde. */
  private bewegteWuerfel = new Set<number>();
  private letzteAngleichung = 0;
  private handGemeldet = false;
  private opt: ErkennerOptionen;

  constructor(private hintergrund: Bild, private einstellungen: Einstellungen, opt: Partial<ErkennerOptionen> = {}) {
    this.opt = { ...OPTIONEN, ...opt };
  }

  get aktuellerHintergrund(): Bild {
    return this.hintergrund;
  }

  get letzteAuswertung(): Auswertung | null {
    return this.letzte;
  }

  /** Neue Einstellungen; das Bild wird neu ausgewertet, liegende Würfel bleiben bekannt. */
  einstellen(e: Einstellungen): void {
    this.einstellungen = e;
    this.bewegt = true;
  }

  /** Nächstes Bild; liefert ein Ereignis, wenn sich etwas Wichtiges getan hat. */
  bild(bild: Bild, zeit: number): Ereignis | null {
    const px: PixelBereich = inPixel(this.einstellungen.bereich, bild.breite, bild.hoehe);
    const vorher = this.vorher;
    this.vorher = bild;
    if (!vorher) {
      this.ruhigSeit = zeit;
      return null;
    }
    let wuerfelBewegt = false;
    this.letzte?.wuerfel.forEach((w, index) => {
      // Auch ein Würfel, der wieder am alten Platz landet, ist ein neuer Wurf.
      // Bildrauschen wird durch die Pixel- und Anteilsschwelle ausgeschlossen.
      if (bewegung(vorher, bild, inPixel(w.rahmen, bild.breite, bild.hoehe)) > 0.08) {
        this.bewegteWuerfel.add(index);
        wuerfelBewegt = true;
      }
    });
    if (wuerfelBewegt || bewegung(vorher, bild, px) > this.opt.bewegungsSchwelle) {
      this.ruhigSeit = zeit;
      this.handGemeldet = false;
      if (!this.bewegt) {
        this.bewegt = true;
        return { typ: 'bewegung' };
      }
      return null;
    }
    if (!this.bewegt) {
      // Ruhig und leer: den Boden langsam ans Licht anpassen.
      if (this.letzte && this.letzte.wuerfel.length === 0 && !this.letzte.randBeruehrt && zeit - this.letzteAngleichung > 1000) {
        this.hintergrund = angleichen(this.hintergrund, bild, 0.1);
        this.letzteAngleichung = zeit;
      }
      return null;
    }
    if (zeit - this.ruhigSeit < this.opt.ruheMs) return null;
    this.bewegt = false;
    const a = auswerten(bild, this.hintergrund, this.einstellungen);
    if (a.randBeruehrt) {
      // Eine Hand liegt still in der Schale: warten, bis sie weg ist.
      this.bewegt = true;
      this.ruhigSeit = zeit;
      if (this.handGemeldet) return null;
      this.handGemeldet = true;
      return { typ: 'hand' };
    }
    const vorige = this.letzte;
    this.letzte = a;
    if (a.wuerfel.length === 0) {
      this.bewegteWuerfel.clear();
      return vorige && vorige.wuerfel.length > 0 ? { typ: 'leer' } : null;
    }
    if (vorige) {
      const toleranz = Math.sqrt(this.einstellungen.wuerfelFlaeche ?? 0.002) * 0.35;
      const zugeordnet = new Set<number>();
      for (const w of a.wuerfel) {
        const index = vorige.wuerfel.findIndex((v, i) => !this.bewegteWuerfel.has(i) && !zugeordnet.has(i) && Math.hypot(v.mitte.x - w.mitte.x, v.mitte.y - w.mitte.y) < toleranz);
        w.liegtNoch = index >= 0;
        if (index >= 0) zugeordnet.add(index);
      }
      this.bewegteWuerfel.clear();
      if (a.wuerfel.every((w) => w.liegtNoch) && a.wuerfel.length === vorige.wuerfel.length) return null;
    }
    return { typ: 'wurf', auswertung: a };
  }
}
