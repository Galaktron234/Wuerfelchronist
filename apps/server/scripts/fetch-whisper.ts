/**
 * Lädt die Modelle für lokale Transkription und Würfelerkennung nach WUERFELCHRONIST_DATA_DIR/modelle.
 * Einmalig auf dem Server ausführen; danach holt der Browser das Modell nur noch
 * vom eigenen Server (Audio verlässt nie das SL-Gerät).
 *
 *   WUERFELCHRONIST_DATA_DIR=/pfad/zu/var pnpm --filter @wuerfelchronist/server models:fetch [modell]
 *
 * Standard: Sprach-/Sprechererkennung und dieCamera. Auswahl: sprache | wuerfel | einzelnes Sprachmodell.
 */
import { mkdirSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { wuerfelmodelleLaden } from './fetch-dice';

/** Modelle für Transkription (Whisper) und Sprechererkennung (pyannote-Segmentierung, WeSpeaker-Stimmabdruck). */
export const MODELLE: Record<string, string[]> = {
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

/** Wiederverwendbar: der Verwaltungsbefehl übergibt nur seine eigenen Argumente. */
export async function modelleLaden(modellName?: string, opts: { dataDir?: string; fetcher?: typeof fetch; log?: (text: string) => void } = {}): Promise<void> {
  const dataDir = opts.dataDir ?? process.env.WUERFELCHRONIST_DATA_DIR ?? resolve(import.meta.dirname, '../../../var');
  const fetcher = opts.fetcher ?? fetch;
  const log = opts.log ?? console.log;
  const auswahl = modellName === 'wuerfel' ? [] : !modellName || modellName === 'sprache' ? Object.keys(MODELLE) : [modellName];
  for (const modell of auswahl) {
    const dateien = Object.hasOwn(MODELLE, modell) ? MODELLE[modell] : undefined;
    if (!dateien) throw new Error(`Unbekanntes Modell: ${modell}. Bekannt: sprache, wuerfel, ${Object.keys(MODELLE).join(', ')}`);
    const ziel = resolve(dataDir, 'modelle', modell);
    for (const f of dateien) {
      const datei = resolve(ziel, f);
      if (existsSync(datei) && statSync(datei).size > 0) {
        log(`vorhanden: ${modell}/${f}`);
        continue;
      }
      const url = `https://huggingface.co/${modell}/resolve/main/${f}`;
      const res = await fetcher(url);
      if (!res.ok) throw new Error(`${modell}/${f}: HTTP ${res.status} (${url})`);
      mkdirSync(dirname(datei), { recursive: true });
      const buf = Buffer.from(await res.arrayBuffer());
      writeFileSync(datei, buf);
      log(`geladen: ${modell}/${f} (${(buf.length / 1e6).toFixed(1)} MB)`);
    }
    log(`Fertig: ${ziel}`);
  }
  if (!modellName || modellName === 'wuerfel') await wuerfelmodelleLaden(dataDir, fetcher, log);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await modelleLaden(process.argv[2]);
}
