import type { Sitzung } from '@wuerfelchronist/shared';
import { store, type LocalStore } from './store';

/** Die Aufnahme gehört zum Spielabend, nicht zur gerade sichtbaren Seite. */
export interface RecordingState {
  sitzungId: string | null;
  startedAt: number | null;
  status: 'idle' | 'starting' | 'recording' | 'stopping';
  error: string | null;
}

let state: RecordingState = { sitzungId: null, startedAt: null, status: 'idle', error: null };
const listeners = new Set<() => void>();
export const getRecordingState = () => state;
export function subscribeRecording(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function publish(next: RecordingState) {
  state = next;
  listeners.forEach((listener) => listener());
}

interface ActiveRecording {
  sitzungId: string;
  recorder: MediaRecorder;
  done: Promise<void>;
}
let active: ActiveRecording | null = null;
let starting: { sitzungId: string; cancelled: boolean; done: Promise<void> } | null = null;

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function recordEvent(db: LocalStore, sitzungId: string, text: string): Promise<void> {
  await db.updateDoc(sitzungId, (data) => {
    const session = data as unknown as Sitzung;
    return { ...data, ereignisse: [...(session.ereignisse ?? []), { zeit: new Date().toISOString(), art: 'aufnahme', text }] };
  });
}

export function startRecording(sitzungId: string): Promise<void> {
  if (active) return active.sitzungId === sitzungId ? Promise.resolve() : Promise.reject(new Error('Es läuft bereits eine Aufnahme für einen anderen Spielabend.'));
  if (starting) return starting.sitzungId === sitzungId ? starting.done : Promise.reject(new Error('Eine andere Aufnahme wird gerade gestartet.'));
  // Ein später eintreffender Chunk darf nach einem Kontowechsel nicht im neuen Konto landen.
  const db = store;
  const job = { sitzungId, cancelled: false, done: Promise.resolve() };
  starting = job;
  publish({ sitzungId, startedAt: null, status: 'starting', error: null });
  job.done = (async () => {
    let stream: MediaStream | null = null;
    let ownRecording: ActiveRecording | null = null;
    try {
      const session = await db.docs.get(sitzungId);
      if (!session || session.deleted || session.data.ende) throw new Error('Der Spielabend läuft nicht mehr.');
      if (job.cancelled) return;
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      if (job.cancelled) { stream.getTracks().forEach((track) => track.stop()); return; }
      const current = await db.docs.get(sitzungId);
      if (job.cancelled || !current || current.deleted || current.data.ende) {
        stream.getTracks().forEach((track) => track.stop());
        if (!job.cancelled) throw new Error('Der Spielabend läuft nicht mehr.');
        return;
      }
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const tracks = stream.getTracks();
      const aufnahmeId = crypto.randomUUID();
      const start = new Date().toISOString();
      const writes: Promise<unknown>[] = [];
      let writeError: unknown = null;
      let nr = 0;
      let resolveDone!: () => void;
      let rejectDone!: (error: unknown) => void;
      const done = new Promise<void>((resolve, reject) => { resolveDone = resolve; rejectDone = reject; });
      // Auch ein vom Gerät ausgelöstes Ende muss keinen unbehandelten Promise-Fehler erzeugen.
      void done.catch(() => undefined);
      const entry: ActiveRecording = { sitzungId, recorder, done };
      ownRecording = entry;
      recorder.ondataavailable = (event) => {
        if (!event.data.size) return;
        const write = db.audio.add({ sitzungId, aufnahmeId, nr: nr++, start, mime: recorder.mimeType || mime || '', blob: event.data }).catch((error: unknown) => {
          writeError ??= error;
          if (active === entry) publish({ ...state, error: message(error) });
        });
        writes.push(write);
      };
      recorder.onerror = (event) => {
        writeError ??= new Error((event as Event & { error?: Error }).error?.message ?? 'Die Aufnahme wurde unterbrochen.');
        if (recorder.state !== 'inactive') recorder.stop();
      };
      recorder.onstop = () => {
        tracks.forEach((track) => track.stop());
        void (async () => {
          await Promise.all(writes);
          try { await recordEvent(db, sitzungId, 'Aufnahme beendet'); } catch (error) { writeError ??= error; }
          if (active === entry) {
            active = null;
            publish({ sitzungId: null, startedAt: null, status: 'idle', error: writeError ? message(writeError) : null });
          }
          if (writeError) rejectDone(writeError); else resolveDone();
        })();
      };
      active = entry;
      recorder.start(10_000);
      publish({ sitzungId, startedAt: Date.now(), status: 'recording', error: null });
      const write = recordEvent(db, sitzungId, 'Aufnahme gestartet').catch((error: unknown) => { writeError ??= error; });
      writes.push(write);
      await write;
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      // Ein abgebrochener Start kann erst nach einem erneuten Start derselben
      // Sitzung scheitern. Er darf dessen Recorder nicht aus der Verwaltung lösen.
      if (active === ownRecording) active = null;
      if (!job.cancelled) publish({ sitzungId: null, startedAt: null, status: 'idle', error: message(error) });
      throw error;
    } finally {
      if (starting === job) starting = null;
    }
  })();
  return job.done;
}

/** Wartet auch auf den letzten dataavailable-Chunk und dessen IndexedDB-Commit. */
export async function stopRecording(sitzungId?: string): Promise<void> {
  if (starting && (!sitzungId || starting.sitzungId === sitzungId)) {
    // Eine noch offene Mikrofonfreigabe darf Abmelden nicht blockieren. Ihr verspätet
    // gelieferter Stream wird im Startpfad sofort geschlossen.
    starting.cancelled = true;
    starting = null;
    if (!active) publish({ sitzungId: null, startedAt: null, status: 'idle', error: null });
  }
  const entry = active;
  if (!entry || (sitzungId && entry.sitzungId !== sitzungId)) return;
  publish({ ...state, status: 'stopping' });
  if (entry.recorder.state !== 'inactive') entry.recorder.stop();
  await entry.done;
}
