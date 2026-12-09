/// <reference lib="webworker" />
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';

/**
 * Transkription im Browser (Whisper über ONNX/WebAssembly). Läuft vollständig auf
 * diesem Gerät: Modell und Laufzeit kommen vom eigenen Server, das Audio verlässt das Gerät nicht.
 */

env.allowLocalModels = false;
env.remoteHost = `${self.location.origin}/modelle/`;
env.remotePathTemplate = '{model}/';
env.useBrowserCache = true;
if (env.backends.onnx.wasm) env.backends.onnx.wasm.wasmPaths = `${self.location.origin}/ort/`;

export const MODELL = 'onnx-community/whisper-base';

export type Anfrage = { audio: Float32Array; sprache: 'german' | 'english' };
export type Antwort =
  | { typ: 'laden'; datei: string; prozent: number }
  | { typ: 'laeuft' }
  | { typ: 'fertig'; segmente: { start: number; ende: number; text: string }[] }
  | { typ: 'fehler'; meldung: string };

let asr: Promise<AutomaticSpeechRecognitionPipeline> | null = null;

self.onmessage = async (e: MessageEvent<Anfrage>) => {
  const post = (a: Antwort) => self.postMessage(a);
  try {
    asr ??= pipeline('automatic-speech-recognition', MODELL, {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: (p: { status: string; file?: string; progress?: number }) => {
        if (p.status === 'progress' && p.file) post({ typ: 'laden', datei: p.file, prozent: Math.round(p.progress ?? 0) });
      },
    }) as Promise<AutomaticSpeechRecognitionPipeline>;
    const model = await asr;
    post({ typ: 'laeuft' });
    const out = (await model(e.data.audio, {
      language: e.data.sprache,
      task: 'transcribe',
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: true,
    })) as { text: string; chunks?: { timestamp: [number, number | null]; text: string }[] };
    const segmente = (out.chunks ?? [{ timestamp: [0, null], text: out.text }]).map((c) => ({
      start: c.timestamp[0] ?? 0,
      ende: c.timestamp[1] ?? c.timestamp[0] ?? 0,
      text: c.text.trim(),
    })).filter((s) => s.text);
    post({ typ: 'fertig', segmente });
  } catch (err) {
    asr = null;
    post({ typ: 'fehler', meldung: err instanceof Error ? err.message : String(err) });
  }
};
