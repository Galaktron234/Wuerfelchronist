/** Published dieCamera artifact contract. Keep the revision-specific URLs immutable. */
export const DIECAMERA_REPO = 'G-G-Games/diecamera-models';
// Published revision shown on the upstream model repository (not the mutable main branch).
export const DIECAMERA_REVISION = '35480b8';
export const DIECAMERA_FILES = [
  'dice-shape.onnx', 'dice-shape.classes.json',
  'dice-value-glyph.onnx', 'dice-value-glyph.classes.json',
  'dice-value.onnx', 'dice-value.classes.json',
  'dice-value-cls.onnx', 'dice-value-cls.classes.json',
] as const;
export type DiceModelFile = typeof DIECAMERA_FILES[number];
export const DIECAMERA_PATH = `${DIECAMERA_REPO}/${DIECAMERA_REVISION}`;
export const diceFileLimit = (file: DiceModelFile) => file.endsWith('.onnx') ? 160 * 1024 * 1024 : 64 * 1024;
export interface DiceModelManifest {
  format: 1;
  revision: string;
  files: Record<DiceModelFile, { sha256: string; size: number }>;
}
export function parseDiceManifest(raw: unknown): DiceModelManifest {
  const m = raw as DiceModelManifest | undefined;
  if (!m || m.format !== 1 || typeof m.revision !== 'string' || !/^[0-9a-f]{40}$/.test(m.revision) || !m.revision.startsWith(DIECAMERA_REVISION) || !m.files || Object.keys(m.files).length !== DIECAMERA_FILES.length)
    throw new Error('Unbekannter dieCamera-Modellstand.');
  for (const file of DIECAMERA_FILES) {
    const f = m.files[file];
    if (!f || typeof f.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(f.sha256) || !Number.isInteger(f.size) || f.size < 1 || f.size > diceFileLimit(file)) throw new Error(`Ungültige Modellmetadaten: ${file}`);
  }
  return m;
}
export function parseDiceClasses(raw: unknown): string[] {
  const list = (raw as { classes?: unknown } | null)?.classes;
  if (!Array.isArray(list) || !list.length || list.length > 128 || !list.every((x) => typeof x === 'string' && x.length > 0 && x.length <= 64) || new Set(list).size !== list.length)
    throw new Error('Ungültige dieCamera-Klassenliste.');
  return list as string[];
}
