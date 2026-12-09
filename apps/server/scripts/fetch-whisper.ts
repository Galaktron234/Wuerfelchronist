/**
 * Lädt das Whisper-Modell für die lokale Transkription nach SLZ_DATA_DIR/modelle.
 * Einmalig auf dem Server ausführen; danach holt der Browser das Modell nur noch
 * vom eigenen Server (Audio verlässt nie das SL-Gerät).
 *
 *   SLZ_DATA_DIR=/pfad/zu/var pnpm --filter @slz/server models:fetch [modell]
 *
 * Standard: onnx-community/whisper-base (mehrsprachig, ca. 80 MB quantisiert).
 */
import { mkdirSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const modell = process.argv[2] ?? 'onnx-community/whisper-base';
const dataDir = process.env.SLZ_DATA_DIR ?? resolve(import.meta.dirname, '../../../var');
const ziel = resolve(dataDir, 'modelle', modell);
const DATEIEN = [
  'config.json',
  'generation_config.json',
  'preprocessor_config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'onnx/encoder_model_quantized.onnx',
  'onnx/decoder_model_merged_quantized.onnx',
];

for (const f of DATEIEN) {
  const datei = resolve(ziel, f);
  if (existsSync(datei) && statSync(datei).size > 0) {
    console.log(`vorhanden: ${f}`);
    continue;
  }
  const url = `https://huggingface.co/${modell}/resolve/main/${f}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${f}: HTTP ${res.status} (${url})`);
  mkdirSync(dirname(datei), { recursive: true });
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(datei, buf);
  console.log(`geladen: ${f} (${(buf.length / 1e6).toFixed(1)} MB)`);
}
console.log(`Fertig: ${ziel}`);
