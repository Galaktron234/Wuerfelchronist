import type { GefundenerWuerfel } from './erkennung';
import { farbAbstand, mittelLab, zuLab, type Lab } from './farbe';
import { anlernen, type Muster, type WuerfelArt } from './lesen';

/**
 * Registrierte Würfel: Jeder Satz gehört einem Spieler, hat eine Art (W20, W6 …),
 * eine Anzahl und eine unter eurem Licht gemessene Farbe. Dazu kommen die angelernten
 * Seiten. Die Sätze gelten für dieses Gerät und diese Kamera und bleiben lokal.
 */

export interface WuerfelSatz {
  id: string;
  /** Held, dem die Würfel gehören (falls einer angelegt ist). */
  heldId: string | null;
  /** Name, unter dem der Wurf erscheint (Spieler oder Held). */
  spieler: string;
  art: WuerfelArt;
  anzahl: number;
  /** Eigene Bezeichnung, z. B. „rot“ oder „Glitzer“. */
  bezeichnung: string;
  farbe: Lab | null;
  farbProben: number;
  /** Mittlere Fläche eines Würfels als Anteil am Bild. */
  flaeche: number | null;
  muster: Muster[];
  geaendert: string;
}

export function neuerSatz(teil: Pick<WuerfelSatz, 'spieler' | 'heldId' | 'art' | 'anzahl' | 'bezeichnung'>): WuerfelSatz {
  return { id: crypto.randomUUID(), ...teil, farbe: null, farbProben: 0, flaeche: null, muster: [], geaendert: new Date().toISOString() };
}

/** Eine bestätigte Messung (Farbe, Größe und bei bekanntem Wert die Seite) übernehmen. */
export function messungUebernehmen(satz: WuerfelSatz, w: GefundenerWuerfel, wert: number | null, muster: Float32Array | null): WuerfelSatz {
  const lab = zuLab(w.farbe);
  const n = satz.farbProben;
  return {
    ...satz,
    farbe: mittelLab(satz.farbe, n, lab),
    farbProben: n + 1,
    flaeche: satz.flaeche === null ? w.flaeche : (satz.flaeche * Math.min(n, 30) + w.flaeche) / (Math.min(n, 30) + 1),
    muster: wert !== null && muster ? anlernen(satz.muster, wert, muster) : satz.muster,
    geaendert: new Date().toISOString(),
  };
}

export interface Zuordnung {
  satzId: string | null;
  /** Gesamtabstand zum besten Satz (Farbe plus Größe). */
  abstand: number;
  sicher: boolean;
}

/** Ab diesem Abstand gilt ein Würfel als keinem Satz zugehörig. */
export const FREMD = 32;
/** Zuordnung sicher, wenn nah genug und deutlich näher als der nächste Satz. */
const SICHER = { abstand: 18, vorsprung: 8 };

function abstandZu(lab: Lab, flaeche: number, s: WuerfelSatz): number {
  if (!s.farbe) return Infinity;
  const groesse = s.flaeche ? 40 * Math.abs(Math.log(flaeche / s.flaeche)) : 0;
  return farbAbstand(lab, s.farbe) + groesse;
}

/** Welchem Satz gehört dieser Würfel? */
export function zuordnen(w: GefundenerWuerfel, saetze: WuerfelSatz[]): Zuordnung {
  const lab = zuLab(w.farbe);
  const liste = saetze.map((s) => ({ id: s.id, d: abstandZu(lab, w.flaeche, s) })).filter((x) => Number.isFinite(x.d)).sort((a, b) => a.d - b.d);
  const erster = liste[0];
  if (!erster || erster.d > FREMD) return { satzId: null, abstand: erster?.d ?? Infinity, sicher: false };
  const zweiter = liste[1]?.d ?? Infinity;
  return { satzId: erster.id, abstand: erster.d, sicher: erster.d <= SICHER.abstand && zweiter - erster.d >= SICHER.vorsprung };
}

/** Paare von Sätzen, deren Farben sich zu ähnlich sind, um sie sicher zu unterscheiden. */
export function aehnlichePaare(saetze: WuerfelSatz[], grenze = 15): [WuerfelSatz, WuerfelSatz, number][] {
  const paare: [WuerfelSatz, WuerfelSatz, number][] = [];
  for (let i = 0; i < saetze.length; i++) {
    for (let j = i + 1; j < saetze.length; j++) {
      const a = saetze[i]!, b = saetze[j]!;
      if (!a.farbe || !b.farbe || a.spieler === b.spieler) continue;
      // Verschieden große Würfel (W6 neben W20) lassen sich auch an der Größe trennen.
      if (a.flaeche && b.flaeche && Math.abs(Math.log(a.flaeche / b.flaeche)) > 0.35) continue;
      const d = farbAbstand(a.farbe, b.farbe);
      if (d < grenze) paare.push([a, b, d]);
    }
  }
  return paare;
}
