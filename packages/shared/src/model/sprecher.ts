/**
 * Sprechererkennung (Diarisierung) nach dem Spielabend, vollständig auf dem SL-Gerät.
 * Die Modelle liefern pro 10-s-Fenster lokale Sprecher (pyannote-Segmentierung) und
 * Stimmabdrücke (WeSpeaker). Hier: reine Rechenschritte, damit sie testbar sind.
 */

/** Klassen der pyannote-Segmentierung 3.0 („powerset“): keine Sprache, je ein Sprecher, je zwei gleichzeitig. */
export const PYANNOTE_KLASSEN: number[][] = [[], [0], [1], [2], [0, 1], [0, 2], [1, 2]];

export interface LokalerAbschnitt {
  start: number;
  ende: number;
  /** Lokaler Sprecher im Fenster (0–2). */
  lokal: number;
}

/**
 * Segmente eines Fensters (Zeiten relativ zum Fenster) in Abschnitte mit genau einem Sprecher umwandeln.
 * Überlappungen und Stille fallen weg, sehr kurze Stücke auch.
 */
export function abschnitteAusFenster(segmente: { id: number; start: number; end: number }[], versatz: number, minDauer = 0.25): LokalerAbschnitt[] {
  const out: LokalerAbschnitt[] = [];
  for (const s of segmente) {
    const sprecher = PYANNOTE_KLASSEN[s.id];
    if (!sprecher || sprecher.length !== 1 || s.end - s.start < minDauer) continue;
    const vorher = out.at(-1);
    if (vorher && vorher.lokal === sprecher[0] && Math.abs(vorher.ende - (s.start + versatz)) < 1e-6) vorher.ende = s.end + versatz;
    else out.push({ start: s.start + versatz, ende: s.end + versatz, lokal: sprecher[0]! });
  }
  return out;
}

function normiert(v: ArrayLike<number>): Float64Array {
  let n = 0;
  for (let i = 0; i < v.length; i++) n += v[i]! * v[i]!;
  n = Math.sqrt(n) || 1;
  const out = new Float64Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i]! / n;
  return out;
}

const skalar = (a: Float64Array, b: Float64Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
};

/**
 * Stimmabdrücke zu Sprechern gruppieren (Kosinus-Ähnlichkeit).
 * Ohne `anzahl`: zusammenfassen, solange zwei Gruppen ähnlicher als `schwelle` sind.
 * Mit `anzahl`: genau so viele Gruppen (z. B. Anzahl Leute am Tisch).
 * Gewichte (Sprechdauer) sorgen dafür, dass lange, saubere Stücke die Gruppenmitte bestimmen.
 * Ergebnis: Gruppennummer je Abdruck, nach erstem Auftreten durchnummeriert (0, 1, 2 …).
 */
export function stimmenGruppieren(abdruecke: ArrayLike<number>[], opts: { schwelle?: number; anzahl?: number; gewichte?: number[] } = {}): number[] {
  const n = abdruecke.length;
  if (n === 0) return [];
  const schwelle = opts.schwelle ?? 0.5;
  const w = opts.gewichte ?? abdruecke.map(() => 1);
  const v = abdruecke.map(normiert);
  const dim = v[0]!.length;

  // 1) Gierig vorgruppieren: in die ähnlichste Gruppe, sonst neue Gruppe.
  type Gruppe = { summe: Float64Array; gewicht: number; mitte: Float64Array };
  const gruppen: Gruppe[] = [];
  const mitte = (g: Gruppe) => (g.mitte = normiert(g.summe));
  const zuordnung = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let beste = -1;
    let sim = -Infinity;
    gruppen.forEach((g, j) => {
      const s = skalar(v[i]!, g.mitte);
      if (s > sim) [sim, beste] = [s, j];
    });
    if (beste >= 0 && sim >= schwelle) {
      const g = gruppen[beste]!;
      for (let d = 0; d < dim; d++) g.summe[d]! += v[i]![d]! * w[i]!;
      g.gewicht += w[i]!;
      mitte(g);
      zuordnung[i] = beste;
    } else {
      const summe = new Float64Array(dim);
      for (let d = 0; d < dim; d++) summe[d] = v[i]![d]! * w[i]!;
      const g = { summe, gewicht: w[i]!, mitte: new Float64Array(dim) };
      mitte(g);
      gruppen.push(g);
      zuordnung[i] = gruppen.length - 1;
    }
  }

  // 2) Ähnlichste Gruppen zusammenlegen (bis Schwelle bzw. gewünschte Anzahl).
  const aktiv = gruppen.map((_, i) => i);
  const ziel = opts.anzahl && opts.anzahl > 0 ? opts.anzahl : 0;
  for (;;) {
    if (aktiv.length <= Math.max(1, ziel)) break;
    let best: [number, number, number] | null = null;
    for (let a = 0; a < aktiv.length; a++) {
      for (let b = a + 1; b < aktiv.length; b++) {
        const s = skalar(gruppen[aktiv[a]!]!.mitte, gruppen[aktiv[b]!]!.mitte);
        if (!best || s > best[2]) best = [a, b, s];
      }
    }
    if (!best || (!ziel && best[2] < schwelle)) break;
    const [a, b] = best;
    const ga = gruppen[aktiv[a]!]!;
    const gb = gruppen[aktiv[b]!]!;
    for (let d = 0; d < dim; d++) ga.summe[d]! += gb.summe[d]!;
    ga.gewicht += gb.gewicht;
    mitte(ga);
    const weg = aktiv[b]!;
    for (let i = 0; i < n; i++) if (zuordnung[i] === weg) zuordnung[i] = aktiv[a]!;
    aktiv.splice(b, 1);
  }

  // 3) Zwei Runden nachschärfen: jeden Abdruck der nächsten Gruppenmitte zuordnen.
  for (let runde = 0; runde < 2; runde++) {
    const mitten = aktiv.map((g) => gruppen[g]!.mitte);
    for (let i = 0; i < n; i++) {
      let beste = 0;
      let sim = -Infinity;
      mitten.forEach((m, j) => {
        const s = skalar(v[i]!, m);
        if (s > sim) [sim, beste] = [s, j];
      });
      zuordnung[i] = aktiv[beste]!;
    }
    for (const g of aktiv) {
      const summe = new Float64Array(dim);
      for (let i = 0; i < n; i++) if (zuordnung[i] === g) for (let d = 0; d < dim; d++) summe[d]! += v[i]![d]! * w[i]!;
      if (summe.some((x) => x !== 0)) {
        gruppen[g]!.summe = summe;
        mitte(gruppen[g]!);
      }
    }
  }

  const nummer = new Map<number, number>();
  return zuordnung.map((g) => {
    if (!nummer.has(g)) nummer.set(g, nummer.size);
    return nummer.get(g)!;
  });
}

/** Jedem Textsegment den Sprecher mit der größten zeitlichen Überlappung zuordnen (oder null). */
export function sprecherZuordnen(segmente: { start: number; ende: number }[], abschnitte: { start: number; ende: number; sprecher: number }[]): (number | null)[] {
  const sortiert = [...abschnitte].sort((a, b) => a.start - b.start);
  return segmente.map((s) => {
    const anteil = new Map<number, number>();
    for (const a of sortiert) {
      if (a.start >= s.ende) break;
      const ueber = Math.min(s.ende, a.ende) - Math.max(s.start, a.start);
      if (ueber > 0) anteil.set(a.sprecher, (anteil.get(a.sprecher) ?? 0) + ueber);
    }
    let beste: number | null = null;
    let max = 0;
    for (const [k, v] of anteil) if (v > max) [max, beste] = [v, k];
    return beste;
  });
}

/** Anzeigename: Zuordnung des SL, sonst „Sprecher n“. */
export function sprecherName(kennung: string | null, namen: Record<string, string>, vorlage = 'Sprecher {n}'): string {
  if (!kennung) return '';
  return namen[kennung]?.trim() || vorlage.replace('{n}', kennung.replace(/^S/, ''));
}
