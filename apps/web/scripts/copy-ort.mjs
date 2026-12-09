// Kopiert die ONNX-Runtime-Dateien (WebAssembly) nach public/ort, damit die
// Transkription ohne CDN läuft. Wird vor dem Build und dem Dev-Server ausgeführt.
import { copyFileSync, mkdirSync, readdirSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';

// pnpm legt Abhängigkeiten als Links ab: transformers → node_modules/onnxruntime-web daneben.
const transformers = realpathSync(resolve(import.meta.dirname, '../node_modules/@huggingface/transformers'));
const src = join(realpathSync(join(transformers, '..', '..', 'onnxruntime-web')), 'dist');
const dest = resolve(import.meta.dirname, '../public/ort');
mkdirSync(dest, { recursive: true });
let n = 0;
for (const f of readdirSync(src)) {
  if (/^ort-wasm-simd-threaded.*\.(wasm|mjs)$/.test(f)) {
    copyFileSync(join(src, f), join(dest, f));
    n++;
  }
}
console.log(`ONNX-Runtime: ${n} Dateien nach public/ort kopiert`);
