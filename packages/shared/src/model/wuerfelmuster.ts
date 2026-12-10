/** Versioned, deliberately small dice descriptors. No photos, owner IDs or camera metadata. */
export const WUERFEL_ARTEN = ['w4', 'w6', 'w8', 'w10', 'w10z', 'w12', 'w20'] as const;
export type WuerfelArt = (typeof WUERFEL_ARTEN)[number];
export const SEITEN: Record<WuerfelArt, number> = { w4: 4, w6: 6, w8: 8, w10: 10, w10z: 10, w12: 12, w20: 20 };
export const WERTE = Object.fromEntries(WUERFEL_ARTEN.map((art) => [art,
  Object.freeze(Array.from({ length: SEITEN[art] }, (_, i) => art === 'w10z' ? i * 10 : i + 1)),
])) as Record<WuerfelArt, readonly number[]>;
export const GLOBAL_MUSTER_FORMAT = 1 as const;
export const MERKMAL_KANTE = 16;
export const MERKMAL_LAENGE = MERKMAL_KANTE ** 2;
export const GLOBAL_JE_SEITE = 6;
export const GLOBAL_VERWALTUNG_SEITE = 20;
export const GLOBAL_MAX = Object.values(SEITEN).reduce((sum, n) => sum + n, 0) * GLOBAL_JE_SEITE;

export interface GlobalMuster {
  format: typeof GLOBAL_MUSTER_FORMAT;
  art: WuerfelArt;
  wert: number;
  merkmal: number[];
}
export interface GlobalMusterStand {
  format: typeof GLOBAL_MUSTER_FORMAT;
  revision: string;
  muster: GlobalMuster[];
}

/** Strict allowlist: never pass through an unknown property, even on an authenticated request. */
export function pruefeGlobalMuster(raw: unknown): GlobalMuster | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (Object.keys(r).length !== 4 || r.format !== GLOBAL_MUSTER_FORMAT ||
    typeof r.art !== 'string' || !WUERFEL_ARTEN.includes(r.art as WuerfelArt) ||
    typeof r.wert !== 'number' || !WERTE[r.art as WuerfelArt].includes(r.wert) ||
    !Array.isArray(r.merkmal) || r.merkmal.length !== MERKMAL_LAENGE) return null;
  const merkmal: number[] = [];
  let sum = 0, squares = 0;
  for (const n of r.merkmal) {
    if (typeof n !== 'number' || !Number.isInteger(n) || n < -127 || n > 127) return null;
    merkmal.push(n === 0 ? 0 : n); sum += n; squares += n * n;
  }
  // Quantized, approximately centered/unit variance descriptors. Reject blank or implausible vectors.
  const rms = Math.sqrt(squares / MERKMAL_LAENGE);
  if (Math.abs(sum / MERKMAL_LAENGE) > 3 || rms < 12 || rms > 17) return null;
  return { format: GLOBAL_MUSTER_FORMAT, art: r.art as WuerfelArt, wert: r.wert, merkmal };
}

export function pruefeGlobalStand(raw: unknown): GlobalMusterStand | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.format !== GLOBAL_MUSTER_FORMAT || typeof r.revision !== 'string' || !/^[a-f0-9]{64}$/.test(r.revision) ||
      !Array.isArray(r.muster) || r.muster.length > GLOBAL_MAX) return null;
  const muster: GlobalMuster[] = [], counts = new Map<string, number>(), seen = new Set<string>();
  for (const rawMuster of r.muster) {
    const m = pruefeGlobalMuster(rawMuster);
    if (!m) return null;
    const key = `${m.art}:${m.wert}`, identity = `${m.art}:${m.merkmal.join(',')}`;
    const n = (counts.get(key) ?? 0) + 1;
    if (n > GLOBAL_JE_SEITE || seen.has(identity)) return null;
    counts.set(key, n); seen.add(identity); muster.push(m);
  }
  return { format: GLOBAL_MUSTER_FORMAT, revision: r.revision, muster };
}

/** Pool a normalized 32×32 face into a coarse quantized descriptor. No source pixels or RGB. */
export function quantisiereWuerfelMerkmal(daten: Float32Array): number[] | null {
  const n = MERKMAL_KANTE * 2;
  if (daten.length !== n * n || !daten.every(Number.isFinite)) return null;
  const pooled: number[] = [];
  for (let y = 0; y < n; y += 2) for (let x = 0; x < n; x += 2) {
    const i = y * n + x;
    pooled.push((daten[i]! + daten[i + 1]! + daten[i + n]! + daten[i + n + 1]!) / 4);
  }
  const mean = pooled.reduce((s, x) => s + x, 0) / MERKMAL_LAENGE;
  const rms = Math.sqrt(pooled.reduce((s, x) => s + (x - mean) ** 2, 0) / MERKMAL_LAENGE);
  if (!Number.isFinite(rms) || rms < 0.1) return null;
  const merkmal = pooled.map((x) => Math.max(-127, Math.min(127, Math.round((x - mean) / rms * 16))));
  return pruefeGlobalMuster({ format: GLOBAL_MUSTER_FORMAT, art: 'w6', wert: 1, merkmal })?.merkmal ?? null;
}

/** Conservative ranked suggestions only. A single known value is not enough to distinguish faces. */
export function globalerWert(varianten: readonly number[][], muster: readonly GlobalMuster[], art: WuerfelArt): { wert: number; guete: number } | null {
  const beste = new Map<number, number>();
  const queries = varianten.filter((q) => q.length === MERKMAL_LAENGE && q.every(Number.isFinite))
    .map((q) => ({ q, norm: Math.sqrt(q.reduce((s, x) => s + x * x, 0)) })).filter((q) => q.norm > 0);
  for (const m of muster) {
    if (m.art !== art) continue;
    let score = -1;
    const normM = Math.sqrt(m.merkmal.reduce((s, x) => s + x * x, 0));
    if (!normM) continue;
    for (const { q, norm } of queries) {
      let dot = 0;
      for (let i = 0; i < MERKMAL_LAENGE; i++) dot += q[i]! * m.merkmal[i]!;
      score = Math.max(score, dot / (normM * norm));
    }
    beste.set(m.wert, Math.max(score, beste.get(m.wert) ?? -1));
  }
  const rang = [...beste].sort((a, b) => b[1] - a[1]);
  const first = rang[0], second = rang[1];
  return first && second && first[1] >= 0.82 && first[1] - second[1] >= 0.08 ? { wert: first[0], guete: Math.min(1, first[1]) } : null;
}
