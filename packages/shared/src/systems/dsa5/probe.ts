/**
 * DSA5-Proben mit analog gewürfelten Ergebnissen.
 * Die App würfelt nicht: Der SL trägt die Würfe ein, die App wertet aus.
 *
 * Quelle: DSA5-Grundregelwerk, Kapitel Proben; Regelwiki "Proben".
 */

export const DSA5_EIGENSCHAFTEN = ['MU', 'KL', 'IN', 'CH', 'FF', 'GE', 'KO', 'KK'] as const;
export type Eigenschaft = (typeof DSA5_EIGENSCHAFTEN)[number];
export type Eigenschaftswerte = Record<Eigenschaft, number>;

/** Startseite des Regelwikis; genaue Seiten kommen aus den Regeldaten. */
export const REGELWIKI = 'https://ulisses-regelwiki.de';

export type ProbeErgebnisArt =
  | 'gelungen'
  | 'misslungen'
  | 'kritischer-erfolg'
  | 'spektakulaerer-erfolg'
  | 'patzer'
  | 'spektakulaerer-patzer';

export interface FertigkeitsprobeEingabe {
  /** Die drei Eigenschaften der Fertigkeit, z. B. ["MU","IN","IN"]. */
  eigenschaften: readonly [Eigenschaft, Eigenschaft, Eigenschaft];
  werte: Eigenschaftswerte;
  /** Fertigkeitswert (FW), mindestens 0. */
  fw: number;
  /** Erleichterung positiv, Erschwernis negativ. Wird auf jede Eigenschaft angewendet. */
  modifikator: number;
  /** Drei analog gewürfelte W20. */
  wuerfe: readonly [number, number, number];
}

export interface FertigkeitsprobeErgebnis {
  art: ProbeErgebnisArt;
  gelungen: boolean;
  /** Übrige Fertigkeitspunkte (negativ bei Misslingen). */
  fpUebrig: number;
  /** Qualitätsstufe 1 bis 6, 0 bei Misslingen. */
  qs: number;
  /** Je Würfel: verbrauchte FP. */
  ausgleich: [number, number, number];
  /** Modifizierte Eigenschaftswerte, gegen die gewürfelt wurde. */
  zielwerte: [number, number, number];
}

export class EingabeFehler extends Error {}

function pruefeW20(w: number): void {
  if (!Number.isInteger(w) || w < 1 || w > 20) {
    throw new EingabeFehler(`Ungültiger W20-Wurf: ${w}`);
  }
}

/** QS aus übrigen FP: 0–3 → 1, 4–6 → 2, … 16+ → 6. */
export function qualitaetsstufe(fpUebrig: number): number {
  if (fpUebrig < 0) return 0;
  return Math.min(6, Math.max(1, Math.ceil(fpUebrig / 3)));
}

export function fertigkeitsprobe(e: FertigkeitsprobeEingabe): FertigkeitsprobeErgebnis {
  e.wuerfe.forEach(pruefeW20);
  if (!Number.isInteger(e.fw) || e.fw < 0) throw new EingabeFehler(`Ungültiger FW: ${e.fw}`);

  const zielwerte = e.eigenschaften.map((ei) => e.werte[ei] + e.modifikator) as [
    number,
    number,
    number,
  ];
  const einsen = e.wuerfe.filter((w) => w === 1).length;
  const zwanziger = e.wuerfe.filter((w) => w === 20).length;

  const ausgleich = e.wuerfe.map((w, i) => Math.max(0, w - zielwerte[i]!)) as [
    number,
    number,
    number,
  ];
  const fpUebrig = e.fw - ausgleich[0] - ausgleich[1] - ausgleich[2];

  if (zwanziger >= 2) {
    return {
      art: zwanziger === 3 ? 'spektakulaerer-patzer' : 'patzer',
      gelungen: false,
      fpUebrig,
      qs: 0,
      ausgleich,
      zielwerte,
    };
  }
  if (einsen >= 2) {
    return {
      art: einsen === 3 ? 'spektakulaerer-erfolg' : 'kritischer-erfolg',
      gelungen: true,
      fpUebrig: Math.max(fpUebrig, 0),
      qs: qualitaetsstufe(Math.max(fpUebrig, 0)),
      ausgleich,
      zielwerte,
    };
  }
  const gelungen = fpUebrig >= 0;
  return {
    art: gelungen ? 'gelungen' : 'misslungen',
    gelungen,
    fpUebrig,
    qs: qualitaetsstufe(fpUebrig),
    ausgleich,
    zielwerte,
  };
}

export interface EinzelprobeErgebnis {
  gelungen: boolean;
  /** 1 oder 20 erfordern laut Regel einen Bestätigungswurf. */
  bestaetigungNoetig: 'kritisch' | 'patzer' | null;
}

/** Eigenschafts-, Attacke- oder Paradeprobe: ein W20 gegen einen Zielwert. */
export function einzelprobe(zielwert: number, modifikator: number, wurf: number): EinzelprobeErgebnis {
  pruefeW20(wurf);
  if (wurf === 1) return { gelungen: true, bestaetigungNoetig: 'kritisch' };
  if (wurf === 20) return { gelungen: false, bestaetigungNoetig: 'patzer' };
  return { gelungen: wurf <= zielwert + modifikator, bestaetigungNoetig: null };
}

/** Schmerzstufe aus aktueller und maximaler Lebensenergie (ohne Sonderregeln wie Zäher Hund). */
export function schmerzstufe(lep: number, lepMax: number): number {
  if (lepMax <= 0) throw new EingabeFehler('LeP-Maximum muss positiv sein');
  let stufe = 0;
  if (lep <= lepMax * 0.75) stufe = 1;
  if (lep <= lepMax * 0.5) stufe = 2;
  if (lep <= lepMax * 0.25) stufe = 3;
  if (lep <= 5) stufe = 4;
  return stufe;
}

/** Schadenspunkte aus Trefferpunkten und Rüstungsschutz, nie negativ. */
export function schadenspunkte(tp: number, rs: number): number {
  return Math.max(0, tp - rs);
}
