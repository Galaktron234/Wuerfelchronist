/**
 * Lädt das Whisper-Modell für die lokale Transkription nach SLZ_DATA_DIR/modelle.
 * Einmalig auf dem Server ausführen; danach holt der Browser das Modell nur noch
 * vom eigenen Server (Audio verlässt nie das SL-Gerät).
 *
 *   SLZ_DATA_DIR=/pfad/zu/var pnpm --filter @slz/server models:fetch [modell]
 *
 * Standard: alle Modelle (Whisper base ca. 80 MB, Sprechererkennung ca. 33 MB).
 */
import { mkdirSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const dataDir = process.env.SLZ_DATA_DIR ?? resolve(import.meta.dirname, '../../../var');

/** Modelle für Transkription (Whisper) und Sprechererkennung (pyannote-Segmentierung, WeSpeaker-Stimmabdruck). */
const MODELLE: Record<string, string[]> = {
  'onnx-community/whisper-base': [
    'config.json',
    'generation_config.json',
    'preprocessor_config.json',
    'tokenizer.json',
    'tokenizer_config.json',
    'onnx/encoder_model_quantized.onnx',
    'onnx/decoder_model_merged_quantized.onnx',
  ],
  'onnx-community/pyannote-segmentation-3.0': ['config.json', 'preprocessor_config.json', 'onnx/model.onnx'],
  'onnx-community/wespeaker-voxceleb-resnet34-LM': ['config.json', 'preprocessor_config.json', 'onnx/model.onnx'],
};

const auswahl = process.argv[2] ? [process.argv[2]] : Object.keys(MODELLE);
for (const modell of auswahl) {
  const dateien = MODELLE[modell];
  if (!dateien) throw new Error(`Unbekanntes Modell: ${modell}. Bekannt: ${Object.keys(MODELLE).join(', ')}`);
  const ziel = resolve(dataDir, 'modelle', modell);
  for (const f of dateien) {
    const datei = resolve(ziel, f);
    if (existsSync(datei) && statSync(datei).size > 0) {
      console.log(`vorhanden: ${modell}/${f}`);
      continue;
    }
    const url = `https://huggingface.co/${modell}/resolve/main/${f}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${modell}/${f}: HTTP ${res.status} (${url})`);
    mkdirSync(dirname(datei), { recursive: true });
    const buf = Buffer.from(await res.arrayBuffer());
    writeFileSync(datei, buf);
    console.log(`geladen: ${modell}/${f} (${(buf.length / 1e6).toFixed(1)} MB)`);
  }
  console.log(`Fertig: ${ziel}`);
}
