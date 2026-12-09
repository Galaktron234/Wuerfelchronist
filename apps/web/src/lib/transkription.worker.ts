/// <reference lib="webworker" />
import { AutoModel, AutoModelForAudioFrameClassification, AutoProcessor, env, pipeline, type AutomaticSpeechRecognitionPipeline, type Tensor } from '@huggingface/transformers';
import { abschnitteAusFenster, sprecherZuordnen, stimmenGruppieren, type LokalerAbschnitt } from '@wuerfelchronist/shared';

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
/** Sprechererkennung: wer spricht wann (pyannote), Stimmabdruck je Stück (WeSpeaker). */
export const SEGMENTIERUNG = 'onnx-community/pyannote-segmentation-3.0';
export const STIMMABDRUCK = 'onnx-community/wespeaker-voxceleb-resnet34-LM';

export type Anfrage = { audio: Float32Array; sprache: 'german' | 'english'; sprecher: boolean; anzahl: number | null };
export type Antwort =
  | { typ: 'laden'; datei: string; prozent: number }
  | { typ: 'laeuft' }
  | { typ: 'sprecher'; prozent: number }
  | { typ: 'fertig'; segmente: { start: number; ende: number; text: string; sprecher: string | null }[] }
  | { typ: 'fehler'; meldung: string };

const RATE = 16_000;
const FENSTER = 10; // Sekunden, wie beim Training der Segmentierung
const MIN_ABDRUCK = 1; // Sekunden Sprache, damit ein Stimmabdruck verlässlich ist

/** Liefert für jedes Textsegment eine anonyme Sprecherkennung („S1“ …) oder null. */
async function sprecherErkennen(audio: Float32Array, segmente: { start: number; ende: number }[], anzahl: number | null, post: (a: Antwort) => void): Promise<(string | null)[]> {
  const progress_callback = (p: { status: string; file?: string; progress?: number }) => {
    if (p.status === 'progress' && p.file) post({ typ: 'laden', datei: p.file, prozent: Math.round(p.progress ?? 0) });
  };
  const segModell = await AutoModelForAudioFrameClassification.from_pretrained(SEGMENTIERUNG, { dtype: 'fp32', device: 'wasm', progress_callback });
  const segProz = await AutoProcessor.from_pretrained(SEGMENTIERUNG, { progress_callback });
  const abdruckModell = await AutoModel.from_pretrained(STIMMABDRUCK, { dtype: 'fp32', device: 'wasm', progress_callback });
  const abdruckProz = await AutoProcessor.from_pretrained(STIMMABDRUCK, { progress_callback });

  const fensterLaenge = FENSTER * RATE;
  const anzahlFenster = Math.ceil(audio.length / fensterLaenge);
  const stuecke: { abschnitte: LokalerAbschnitt[]; abdruck: Float32Array; dauer: number }[] = [];
  for (let f = 0; f < anzahlFenster; f++) {
    const teil = audio.subarray(f * fensterLaenge, Math.min(audio.length, (f + 1) * fensterLaenge));
    if (teil.length < RATE) continue;
    const { logits } = (await segModell(await segProz(teil))) as { logits: Tensor };
    const diar = segProz as unknown as { post_process_speaker_diarization(l: Tensor, n: number): { id: number; start: number; end: number }[][] };
    const ergebnis = diar.post_process_speaker_diarization(logits, teil.length)[0] ?? [];
    const abschnitte = abschnitteAusFenster(ergebnis, f * FENSTER);
    for (const lokal of [0, 1, 2]) {
      const eigene = abschnitte.filter((a) => a.lokal === lokal);
      const dauer = eigene.reduce((s, a) => s + a.ende - a.start, 0);
      if (dauer < MIN_ABDRUCK) continue;
      const samples = new Float32Array(Math.round(dauer * RATE) + eigene.length);
      let pos = 0;
      for (const a of eigene) {
        const stueck = audio.subarray(Math.round(a.start * RATE), Math.round(a.ende * RATE));
        samples.set(stueck, pos);
        pos += stueck.length;
      }
      const ausgabe = (await abdruckModell(await abdruckProz(samples.subarray(0, pos)))) as Record<string, Tensor>;
      const tensor = Object.values(ausgabe)[0]!;
      stuecke.push({ abschnitte: eigene, abdruck: tensor.data as Float32Array, dauer });
    }
    post({ typ: 'sprecher', prozent: Math.round(((f + 1) / anzahlFenster) * 100) });
  }
  const gruppen = stimmenGruppieren(stuecke.map((s) => s.abdruck), { schwelle: 0.45, anzahl: anzahl ?? undefined, gewichte: stuecke.map((s) => s.dauer) });
  const abschnitte = stuecke.flatMap((s, i) => s.abschnitte.map((a) => ({ start: a.start, ende: a.ende, sprecher: gruppen[i]! })));
  return sprecherZuordnen(segmente, abschnitte).map((g) => (g === null ? null : `S${g + 1}`));
}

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
    const sprecher = e.data.sprecher ? await sprecherErkennen(e.data.audio, segmente, e.data.anzahl, post) : segmente.map(() => null);
    post({ typ: 'fertig', segmente: segmente.map((s, i) => ({ ...s, sprecher: sprecher[i] ?? null })) });
  } catch (err) {
    asr = null;
    post({ typ: 'fehler', meldung: err instanceof Error ? err.message : String(err) });
  }
};
