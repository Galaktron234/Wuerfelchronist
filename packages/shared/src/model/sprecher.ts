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

/** Feste Anzahl: weit entfernte Startzentren, danach gewichtete Zuordnung in O(n · k · Dimension). */
function festeGruppen(v: Float64Array[], gewichte: number[], anzahl: number): number[] {
  if (anzahl === 1) return v.map(() => 0);
  if (anzahl === v.length) return v.map((_, i) => i);
  const dimension = v[0]!.length;
  const mitten = [v[0]!];
  const gewaehlt = new Set([0]);
  const zuordnung = v.map(() => 0);
  // Für jedes Stück genügt der Abstand zum bisher nächsten Zentrum; keine n×n-Matrix.
  const naechste = v.map((x) => skalar(x, mitten[0]!));
  while (mitten.length < anzahl) {
    let kandidat = -1;
    for (let i = 0; i < v.length; i++) {
      if (!gewaehlt.has(i) && (kandidat < 0 || naechste[i]! < naechste[kandidat]!)) kandidat = i;
    }
    gewaehlt.add(kandidat);
    zuordnung[kandidat] = mitten.length;
    const mitte = v[kandidat]!;
    mitten.push(mitte);
    for (let i = 0; i < v.length; i++) naechste[i] = Math.max(naechste[i]!, skalar(v[i]!, mitte));
  }

  for (let runde = 0; runde < 12; runde++) {
    let geaendert = false;
    const belegt = new Int32Array(anzahl);
    for (let i = 0; i < v.length; i++) {
      // Bei identischen Stimmen/Zentren bleibt die bisherige Gruppe bestehen.
      let beste = zuordnung[i]!;
      let aehnlichkeit = skalar(v[i]!, mitten[beste]!);
      for (let g = 0; g < anzahl; g++) {
        const s = skalar(v[i]!, mitten[g]!);
        if (s > aehnlichkeit) [beste, aehnlichkeit] = [g, s];
      }
      geaendert ||= beste !== zuordnung[i];
      zuordnung[i] = beste;
      belegt[beste]!++;
    }
    // Ein verrutschtes Zentrum darf keine der ausdrücklich gewünschten Gruppen verlieren.
    for (let g = 0; g < anzahl; g++) {
      if (belegt[g]) continue;
      let kandidat = -1;
      let aehnlichkeit = Infinity;
      for (let i = 0; i < v.length; i++) {
        const vorher = zuordnung[i]!;
        if (belegt[vorher]! <= 1) continue;
        const s = skalar(v[i]!, mitten[vorher]!);
        if (kandidat < 0 || s < aehnlichkeit) [kandidat, aehnlichkeit] = [i, s];
      }
      belegt[zuordnung[kandidat]!]!--;
      zuordnung[kandidat] = g;
      belegt[g] = 1;
      geaendert = true;
    }
    const summen = Array.from({ length: anzahl }, () => new Float64Array(dimension));
    for (let i = 0; i < v.length; i++) {
      const summe = summen[zuordnung[i]!]!;
      for (let d = 0; d < dimension; d++) summe[d]! += v[i]![d]! * gewichte[i]!;
    }
    for (let g = 0; g < anzahl; g++) mitten[g] = normiert(summen[g]!);
    // Nach der ersten Zuordnung wurden die Startzentren erstmals gewichtet;
    // auch ohne geänderte Zuordnung müssen diese neuen Zentren geprüft werden.
    if (!geaendert && runde > 0) break;
  }
  return zuordnung;
}

function nummerieren(zuordnung: number[]): number[] {
  const nummer = new Map<number, number>();
  return zuordnung.map((g) => {
    if (!nummer.has(g)) nummer.set(g, nummer.size);
    return nummer.get(g)!;
  });
}

/**
 * Stimmabdrücke zu Sprechern gruppieren (Kosinus-Ähnlichkeit).
 * Ohne `anzahl`: zusammenfassen, solange zwei Gruppen ähnlicher als `schwelle` sind.
 * Mit `anzahl`: genau so viele Gruppen, höchstens eine je Abdruck (z. B. Anzahl Leute am Tisch).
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
  if (opts.anzahl !== undefined) {
    if (!Number.isInteger(opts.anzahl) || opts.anzahl < 1) throw new RangeError('Die Sprecheranzahl muss eine positive ganze Zahl sein.');
    return nummerieren(festeGruppen(v, w, Math.min(n, opts.anzahl)));
  }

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

  // 2) Ähnlichste Gruppen zusammenlegen, solange die Schwelle erreicht ist.
  const aktiv = gruppen.map((_, i) => i);
  for (;;) {
    if (aktiv.length <= 1) break;
    let best: [number, number, number] | null = null;
    for (let a = 0; a < aktiv.length; a++) {
      for (let b = a + 1; b < aktiv.length; b++) {
        const s = skalar(gruppen[aktiv[a]!]!.mitte, gruppen[aktiv[b]!]!.mitte);
        if (!best || s > best[2]) best = [a, b, s];
      }
    }
    if (!best || best[2] < schwelle) break;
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

  return nummerieren(zuordnung);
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
