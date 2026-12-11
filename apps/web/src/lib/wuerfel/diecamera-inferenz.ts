import { inPixel, type Bereich, type Bild } from './bild';
import type { WuerfelArt } from '@wuerfelchronist/shared';

export type ModellArt = Exclude<WuerfelArt, 'w10z'>;
export interface Treffer { rahmen: Bereich; klasse: string; guete: number }
export interface ModellLesung { rahmen: Bereich; art: ModellArt; wert: number | null; guete: number }
export interface ModellAusgabe { dims: readonly number[]; data: Float32Array }
export type Modell = (daten: Float32Array, dims: number[]) => Promise<ModellAusgabe>;
const DETEKTOR = 640, KLASSIFIKATOR = 224;
const MAX_TREFFER = 32;
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];

export function modellArt(label: string): ModellArt | null {
  const match = /^(?:d|w)(4|6|8|10|12|20)$/i.exec(label.trim());
  return match ? `w${match[1]}` as ModellArt : null;
}
function validiereBild(bild: Bild) {
  if (!Number.isInteger(bild.breite) || !Number.isInteger(bild.hoehe) || bild.breite < 1 || bild.hoehe < 1 || bild.breite * bild.hoehe > 16_777_216 || bild.daten.length !== bild.breite * bild.hoehe * 4) throw new Error('Ungültiges Kamerabild.');
}
/** Bilinear sampling in RGB, HWC RGBA -> NCHW; no Canvas or GPU needed. */
function pixel(bild: Bild, x: number, y: number, c: number): number {
  x = Math.max(0, Math.min(bild.breite - 1, x)); y = Math.max(0, Math.min(bild.hoehe - 1, y));
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(x0 + 1, bild.breite - 1), y1 = Math.min(y0 + 1, bild.hoehe - 1);
  const fx = x - x0, fy = y - y0, a = bild.daten;
  const p = (xx: number, yy: number) => a[(yy * bild.breite + xx) * 4 + c]!;
  return ((1 - fy) * ((1 - fx) * p(x0, y0) + fx * p(x1, y0)) + fy * ((1 - fx) * p(x0, y1) + fx * p(x1, y1))) / 255;
}
export function schalenBild(bild: Bild, bereich: Bereich): Bild {
  validiereBild(bild);
  if (Object.values(bereich).some((n) => !Number.isFinite(n)) || bereich.b <= 0 || bereich.h <= 0) throw new Error('Ungültiger Schalenbereich.');
  const { x0, x1, y0, y1 } = inPixel(bereich, bild.breite, bild.hoehe);
  const breite = x1 - x0, hoehe = y1 - y0, daten = new Uint8ClampedArray(breite * hoehe * 4);
  for (let y = y0; y < y1; y++) daten.set(bild.daten.subarray((y * bild.breite + x0) * 4, (y * bild.breite + x1) * 4), (y - y0) * breite * 4);
  return {breite, hoehe, daten};
}
/** Pinned exports accept RGB 0..1; BGR/255 conversion is baked into the ONNX graph. */
export function letterbox(bild: Bild) {
  validiereBild(bild);
  const scale = Math.min(DETEKTOR / bild.breite, DETEKTOR / bild.hoehe);
  const w = Math.max(1, Math.round(bild.breite * scale)), h = Math.max(1, Math.round(bild.hoehe * scale));
  const x0 = Math.floor((DETEKTOR - w) / 2), y0 = Math.floor((DETEKTOR - h) / 2);
  const daten = new Float32Array(3 * DETEKTOR ** 2).fill(114 / 255);
  for (let c = 0; c < 3; c++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    daten[c * DETEKTOR ** 2 + (y + y0) * DETEKTOR + x + x0] = pixel(bild, (x + .5) * bild.breite / w - .5, (y + .5) * bild.hoehe / h - .5, c);
  }
  const rahmen = (cx: number, cy: number, b: number, h0: number): Bereich | null => {
    const clip = (n: number) => Math.min(1, Math.max(0, n));
    const x = clip((cx - b / 2 - x0) / w), y = clip((cy - h0 / 2 - y0) / h);
    const x1 = clip((cx + b / 2 - x0) / w), y1 = clip((cy + h0 / 2 - y0) / h);
    return x1 > x && y1 > y ? {x, y, b: x1 - x, h: y1 - y} : null;
  };
  return {daten, rahmen};
}
export function iou(a: Bereich, b: Bereich): number {
  const overlap = Math.max(0, Math.min(a.x + a.b, b.x + b.b) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return Math.min(1, overlap / (a.b * a.h + b.b * b.h - overlap || 1));
}
/** Pinned YOLOX exports: [1,N,5+C], decoded xywh, objectness, class probabilities.
 * Grid/stride decoding is already in the graph. YOLOv8 and NMS exports are not interchangeable. */
export function dekodiereYoloX(output: ModellAusgabe, klassen: readonly string[], map: ReturnType<typeof letterbox>['rahmen'], threshold = .35): Treffer[] {
  const channels = 5 + klassen.length, d = output.dims;
  if (!klassen.length || d.length !== 3 || d[0] !== 1 || d[2] !== channels) throw new Error(`Unbekannter YOLOX-Ausgabevertrag: [${d.join(',')}], erwartet [1,N,${channels}].`);
  const n = d[1]!;
  if (!Number.isInteger(n) || n < 1 || n > 50_000 || output.data.length !== n * channels) throw new Error('Ungültige YOLOX-Ausgabegröße.');
  const at = (i: number, c: number) => output.data[i * channels + c]!;
  const hits: Treffer[] = [];
  for (let i = 0; i < n; i++) {
    const objectness = at(i, 4);
    if (!Number.isFinite(objectness) || objectness <= 0 || objectness > 1) continue;
    let best = -1, score = threshold;
    for (let c = 0; c < klassen.length; c++) {
      const p = at(i, c + 5), confidence = objectness * p;
      if (p >= 0 && p <= 1 && confidence > score) { best = c; score = confidence; }
    }
    if (best < 0) continue;
    const cx = at(i, 0), cy = at(i, 1), w = at(i, 2), h = at(i, 3);
    if (![cx, cy, w, h].every(Number.isFinite) || w <= 0 || h <= 0) continue;
    const r = map(cx, cy, w, h);
    if (r) hits.push({rahmen: r, klasse: klassen[best]!, guete: score});
  }
  const selected: Treffer[] = [];
  // Cross-class NMS: two class labels for the same physical die are not two dice.
  for (const h of hits.sort((a, b) => b.guete - a.guete).slice(0, 300)) {
    if (selected.every((s) => iou(s.rahmen, h.rahmen) <= .45)) selected.push(h);
    if (selected.length >= MAX_TREFFER) break;
  }
  return selected;
}
/** Both crop readers use a 10% margin and stretch to 224 square. Only ConvNeXt
 * expects ImageNet normalization; the whole-die YOLOv8 classifier expects RGB 0..1. */
function ausschnittTensor(bild: Bild, r: Bereich, imagenet: boolean): Float32Array {
  validiereBild(bild);
  const {x0, x1, y0, y1} = inPixel({x: r.x - r.b * .1, y: r.y - r.h * .1, b: r.b * 1.2, h: r.h * 1.2}, bild.breite, bild.hoehe);
  const data = new Float32Array(3 * KLASSIFIKATOR ** 2);
  for (let c = 0; c < 3; c++) for (let y = 0; y < KLASSIFIKATOR; y++) for (let x = 0; x < KLASSIFIKATOR; x++) {
    const v = pixel(bild, Math.max(x0, Math.min(x1 - 1, x0 + (x + .5) * (x1 - x0) / KLASSIFIKATOR - .5)), Math.max(y0, Math.min(y1 - 1, y0 + (y + .5) * (y1 - y0) / KLASSIFIKATOR - .5)), c);
    data[c * KLASSIFIKATOR ** 2 + y * KLASSIFIKATOR + x] = imagenet ? (v - MEAN[c]!) / STD[c]! : v;
  }
  return data;
}
export const zifferTensor = (bild: Bild, r: Bereich) => ausschnittTensor(bild, r, true);
export const wuerfelTensor = (bild: Bild, r: Bereich) => ausschnittTensor(bild, r, false);
function besterWert(legal: Map<number, number>): {wert: number | null; guete: number} {
  const best = [...legal].sort((a, b) => b[1] - a[1]);
  const [wert, guete] = best[0] ?? [0, 0];
  return {wert: guete >= .35 && guete - (best[1]?.[1] ?? 0) >= .05 ? wert : null, guete};
}
/** Classifier returns logits. Range gate; use full softmax confidence so out-of-range
 * predictions cannot become artificially confident merely because of a smaller die. */
export function dekodiereWert(output: ModellAusgabe, klassen: readonly string[], art: ModellArt): {wert: number | null; guete: number} {
  if (output.dims.length !== 2 || output.dims[0] !== 1 || output.dims[1] !== klassen.length || output.data.length !== klassen.length || !output.data.every(Number.isFinite)) throw new Error('Unbekannter Zahlenklassifikator-Ausgabevertrag.');
  const maximum = Math.max(...output.data), p = Array.from(output.data, (x) => Math.exp(x - maximum)), total = p.reduce((a, b) => a + b, 0);
  const legal = new Map<number, number>();
  klassen.forEach((s, i) => {
    if (!/^(?:0|[1-9]|1\d|20)$/.test(s)) return;
    let value = Number(s);
    if (art === 'w10' && value === 0) value = 10;
    if (value >= 1 && value <= Number(art.slice(1))) legal.set(value, (legal.get(value) ?? 0) + p[i]! / total);
  });
  return besterWert(legal);
}
/** The whole-die export already applies softmax over all 60 type/face classes.
 * Keep those probabilities; a second softmax or range renormalization is incorrect. */
export function dekodiereWuerfelWert(output: ModellAusgabe, klassen: readonly string[], art: ModellArt): {wert: number | null; guete: number} {
  if (output.dims.length !== 2 || output.dims[0] !== 1 || output.dims[1] !== klassen.length || output.data.length !== klassen.length || !output.data.every((p) => Number.isFinite(p) && p >= 0 && p <= 1) || Math.abs(output.data.reduce((a, b) => a + b, 0) - 1) > .001) throw new Error('Unbekannter Würfelklassifikator-Ausgabevertrag.');
  const legal = new Map<number, number>();
  klassen.forEach((s, i) => {
    const match = /^(d(?:4|6|8|10|12|20))_(0|[1-9]|1\d|20)$/.exec(s);
    if (!match || modellArt(match[1]!) !== art) return;
    let value = Number(match[2]);
    if (art === 'w10' && value === 0) value = 10;
    if (value >= 1 && value <= Number(art.slice(1))) legal.set(value, (legal.get(value) ?? 0) + output.data[i]!);
  });
  return besterWert(legal);
}
function mittig(inner: Bereich, outer: Bereich) {
  const x = inner.x + inner.b / 2, y = inner.y + inner.h / 2;
  return x >= outer.x && x <= outer.x + outer.b && y >= outer.y && y <= outer.y + outer.h;
}
/** Model outputs are always suggestions. No owner, player or session information is passed here. */
export async function liesWuerfel(bild: Bild, models: {shape: Modell; glyph: Modell; value: Modell; whole: Modell; shapes: string[]; glyphs: string[]; values: string[]; wholeValues: string[]}): Promise<ModellLesung[]> {
  const {daten, rahmen} = letterbox(bild);
  const dims = [1, 3, DETEKTOR, DETEKTOR];
  const dice = dekodiereYoloX(await models.shape(daten, dims), models.shapes, rahmen).flatMap((t) => {
    const art = modellArt(t.klasse); return art ? [{...t, art}] : [];
  });
  if (!dice.length) return [];
  const glyphs = dice.some((d) => d.art !== 'w6') ? dekodiereYoloX(await models.glyph(daten, dims), models.glyphs, rahmen) : [];
  // Associate a numeral with exactly one die. Ambiguous overlapping boxes are not guessed.
  const matched = new Map<Treffer, Treffer[]>();
  for (const g of glyphs) {
    const art = modellArt(g.klasse);
    const candidates = dice.filter((d) => (!art || art === d.art) && mittig(g.rahmen, d.rahmen) && g.rahmen.b * g.rahmen.h <= d.rahmen.b * d.rahmen.h);
    if (candidates.length === 1) { const d = candidates[0]!; matched.set(d, [...(matched.get(d) ?? []), g]); }
  }
  const result: ModellLesung[] = [];
  // Sequential classifier calls avoid a many-dice burst allocating many sessions/tensors.
  for (const d of dice) {
    const g = matched.get(d);
    // The pinned glyph detector has no d6 class. Its whole-die reader is required
    // for W6; assigning a differently typed glyph would fabricate a numeral crop.
    const v = d.art === 'w6'
      ? dekodiereWuerfelWert(await models.whole(wuerfelTensor(bild, d.rahmen), [1, 3, KLASSIFIKATOR, KLASSIFIKATOR]), models.wholeValues, d.art)
      : g?.length === 1 ? dekodiereWert(await models.value(zifferTensor(bild, g[0]!.rahmen), [1, 3, KLASSIFIKATOR, KLASSIFIKATOR]), models.values, d.art) : {wert: null, guete: 0};
    result.push({rahmen: d.rahmen, art: d.art, wert: v.wert, guete: Math.min(d.guete, d.art === 'w6' ? 1 : g?.[0]?.guete ?? 0, v.guete)});
  }
  return result;
}
/** One-to-one, unambiguous spatial matching with the existing motion/foreground tracker. */
export function modellZuordnen(rahmen: readonly Bereich[], modelle: readonly ModellLesung[]): Map<number, ModellLesung> {
  const result = new Map<number, ModellLesung>();
  const used = new Set<number>();
  for (const [i, r] of rahmen.entries()) {
    const matches = modelle.map((m, j) => ({m, j, score: iou(r, m.rahmen)})).filter((x) => x.score >= .35).sort((a, b) => b.score - a.score);
    const best = matches[0];
    if (!best || used.has(best.j) || best.score - (matches[1]?.score ?? 0) < .15 || rahmen.some((other, k) => k !== i && iou(other, best.m.rahmen) >= best.score - .15)) continue;
    used.add(best.j); result.set(i, best.m);
  }
  return result;
}
