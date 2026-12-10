import * as ort from 'onnxruntime-web';
import { parseDiceClasses, type DiceModelFile } from '@wuerfelchronist/shared';
import { modellDateien } from './diecamera-assets';
import { modellArt, type Modell } from './diecamera-inferenz';

// WASM is supported without WebGPU or cross-origin isolation; a single thread
// avoids requiring COOP/COEP on the existing reverse proxy.
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = `${self.location.origin}/ort/`;

export async function initialisieren() {
  const get = await modellDateien();
  const klassen = async (f: DiceModelFile) => parseDiceClasses(JSON.parse(new TextDecoder().decode(await get(f))));
  const shapes = await klassen('dice-shape.classes.json');
  const glyphs = await klassen('dice-value-glyph.classes.json');
  const values = await klassen('dice-value.classes.json');
  if (new Set(shapes.map(modellArt).filter(Boolean)).size !== 6 || values.length !== 21 || !Array.from({length: 21}, (_, n) => String(n)).every((n) => values.includes(n))) throw new Error('dieCamera-Klassenvertrag entspricht nicht dem dokumentierten Modell.');
  const sessions: ort.InferenceSession[] = [];
  async function modell(f: DiceModelFile): Promise<Modell> {
    const session = await ort.InferenceSession.create(new Uint8Array(await get(f)), {executionProviders: ['wasm']});
    sessions.push(session);
    if (session.inputNames.length !== 1 || session.outputNames.length !== 1) throw new Error(`Unbekannter ONNX-Vertrag: ${f}`);
    return async (daten, dims) => {
      const tensor = new ort.Tensor('float32', daten, dims);
      let out: Awaited<ReturnType<ort.InferenceSession["run"]>> | undefined;
      try {
        out = await session.run({[session.inputNames[0]!]: tensor});
        const t = out[session.outputNames[0]!];
        if (!t || t.type !== 'float32') throw new Error(`Unerwartete ONNX-Ausgabe: ${f}`);
        return {dims: [...t.dims], data: new Float32Array(t.data as Float32Array)};
      } finally { tensor.dispose(); if (out) for (const t of Object.values(out)) t.dispose(); }
    };
  }
  try {
    // Sequential initialization bounds peak memory on phones and tablets.
    const shape = await modell('dice-shape.onnx'), glyph = await modell('dice-value-glyph.onnx'), value = await modell('dice-value.onnx');
    return {shape, glyph, value, shapes, glyphs, values, release: async () => { await Promise.allSettled(sessions.map((s) => s.release())); }};
  } catch (error) { await Promise.allSettled(sessions.map((s) => s.release())); throw error; }
}
