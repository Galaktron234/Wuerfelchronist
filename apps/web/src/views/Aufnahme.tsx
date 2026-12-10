import type { Sitzung } from '@wuerfelchronist/shared';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLive, type Doc } from '../lib/docs';
import { getRecordingState, startRecording, stopRecording, subscribeRecording } from '../lib/aufnahme';
import { transkriptSpeichern } from '../lib/transkript';
import { store } from '../lib/store';
import type { Antwort } from '../lib/transkription.worker';
import { ConfirmButton, fmt, Section, useT } from './ui';

/**
 * Audio-Mitschnitt: Während des Spiels wird nur aufgenommen (lokal, IndexedDB).
 * Nach dem Spielabend wandelt das Gerät die Aufnahme in Text um; nur der Text
 * geht an den Server, danach wird das Audio gelöscht.
 */

const L = {
  de: {
    startet: 'Aufnahme startet …', speichert: 'Aufnahme wird gespeichert …', andere: 'Es läuft bereits eine Aufnahme für einen anderen Spielabend.', starten: 'Aufnahme starten', stoppen: 'Aufnahme beenden', laeuft: 'Aufnahme läuft lokal · {dauer}', keinMikro: 'Kein Mikrofon verfügbar oder Zugriff verweigert.',
    titel: 'Audio-Mitschnitt', aufGeraet: 'Auf diesem Gerät: {n} Aufnahme(n), {mb} MB. Das Audio verlässt dieses Gerät nicht.', umwandeln: 'In Text umwandeln',
    sprache: 'Sprache', deutsch: 'Deutsch', englisch: 'Englisch', laden: 'Lade Sprachmodell: {datei} {prozent} %', rechnet: 'Wandle um … das kann einige Minuten dauern.',
    fertig: 'Transkript erstellt, Audio gelöscht.', fehler: 'Umwandlung fehlgeschlagen: {meldung}', verwerfen: 'Audio löschen', wirklich: 'Wirklich?', ersetzen: 'Vorhandenes Transkript einschließlich deiner Korrekturen ersetzen?', bestaetigungFehlt: 'Es gibt inzwischen ein Transkript. Bitte bestätige dessen Ersetzung.',
    hinweisModell: 'Das Sprachmodell wird beim ersten Mal vom eigenen Server geladen und danach im Browser vorgehalten.',
    sprecherErkennen: 'Sprecher erkennen (anonym)', anzahl: 'Leute am Tisch (optional, verbessert die Erkennung)', sprecherLaeuft: 'Erkenne Sprecher … {prozent} %',
  },
  en: {
    startet: 'Starting recording …', speichert: 'Saving recording …', andere: 'Another session is already being recorded.', starten: 'Start recording', stoppen: 'Stop recording', laeuft: 'Recording locally · {dauer}', keinMikro: 'No microphone available or access denied.',
    titel: 'Audio recording', aufGeraet: 'On this device: {n} recording(s), {mb} MB. The audio never leaves this device.', umwandeln: 'Convert to text',
    sprache: 'Language', deutsch: 'German', englisch: 'English', laden: 'Loading speech model: {datei} {prozent} %', rechnet: 'Converting … this can take a few minutes.',
    fertig: 'Transcript created, audio deleted.', fehler: 'Conversion failed: {meldung}', verwerfen: 'Delete audio', wirklich: 'Really?', ersetzen: 'Replace the existing transcript including your corrections?', bestaetigungFehlt: 'A transcript has been added. Please confirm that you want to replace it.',
    hinweisModell: 'The speech model is loaded from your own server the first time and then kept in the browser.',
    sprecherErkennen: 'Detect speakers (anonymous)', anzahl: 'People at the table (optional, improves detection)', sprecherLaeuft: 'Detecting speakers … {prozent} %',
  },
};

const mmss = (sek: number) => `${Math.floor(sek / 60)}:${String(Math.floor(sek % 60)).padStart(2, '0')}`;

function useRecording() {
  const state = useSyncExternalStore(subscribeRecording, getRecordingState, getRecordingState);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (state.startedAt === null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [state.startedAt]);
  return { ...state, dauer: mmss(Math.max(0, now - (state.startedAt ?? now)) / 1000) };
}

/** Knopf im Spieltisch. Die Aufnahme läuft beim Wechsel der Seite weiter. */
export function AufnahmeKnopf({ sitzung }: { sitzung: Doc<Sitzung> }) {
  const l = useT(L);
  const recording = useRecording();
  const own = recording.sitzungId === sitzung.id;
  return (
    <span className="row" style={{ gap: 8 }}>
      {own ? (
        <>
          <span className="aufnahme-an" role="status">{recording.status === 'starting' ? l.startet : recording.status === 'stopping' ? l.speichert : fmt(l.laeuft, { dauer: recording.dauer })}</span>
          <button type="button" disabled={recording.status === 'stopping'} onClick={() => void stopRecording(sitzung.id).catch(() => undefined)}>{l.stoppen}</button>
        </>
      ) : (
        <button type="button" disabled={recording.status !== 'idle'} title={recording.status !== 'idle' ? l.andere : undefined} onClick={() => void startRecording(sitzung.id).catch(() => undefined)}>{l.starten}</button>
      )}
      {recording.error && <span className="warn-text" role="alert">{recording.error}</span>}
    </span>
  );
}

/** Sichtbar in der App-Hülle, auch beim Nachschlagen außerhalb des Spieltisches. */
export function AufnahmeStatus() {
  const l = useT(L);
  const recording = useRecording();
  if (recording.status === 'idle') return recording.error ? <p className="warn-text" role="alert">{recording.error}</p> : null;
  return (
    <div className="row aufnahme-an no-print" role="status" style={{ gap: 8 }}>
      <span>{recording.status === 'starting' ? l.startet : recording.status === 'stopping' ? l.speichert : fmt(l.laeuft, { dauer: recording.dauer })}</span>
      <button type="button" disabled={recording.status === 'stopping'} onClick={() => void stopRecording().catch(() => undefined)}>{l.stoppen}</button>
    </div>
  );
}

/** Audio dekodieren und auf 16 kHz mono bringen (Eingabeformat von Whisper). */
async function zu16kMono(blob: Blob): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(1, 1, 16000);
  const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
  if (buf.numberOfChannels === 1) return buf.getChannelData(0);
  const out = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) out[i]! += d[i]! / buf.numberOfChannels;
  }
  return out;
}

type Status = { art: 'leer' } | { art: 'laden'; datei: string; prozent: number } | { art: 'rechnet' } | { art: 'sprecher'; prozent: number } | { art: 'fertig' } | { art: 'fehler'; meldung: string };

/** Abschnitt im Logbuch: vorhandene Aufnahmen umwandeln oder verwerfen. */
export function Aufnahmen({ sitzung, beforeConvert, onBusyChange }: { sitzung: Doc<Sitzung>; beforeConvert?(): Promise<void>; onBusyChange?(busy: boolean): void }) {
  const l = useT(L);
  const teile = useLive(() => store.audio.where('sitzungId').equals(sitzung.id).toArray(), [sitzung.id], []);
  const [sprache, setSprache] = useState<'german' | 'english'>('german');
  const [sprecher, setSprecher] = useState(true);
  const [anzahl, setAnzahl] = useState('');
  const [status, setStatus] = useState<Status>({ art: 'leer' });
  const workerRef = useRef<Worker | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; workerRef.current?.terminate(); };
  }, []);

  if (teile.length === 0 && status.art !== 'fertig') return null;
  const aufnahmen = [...new Set(teile.map((t) => t.aufnahmeId))];
  const mb = (teile.reduce((s, t) => s + t.blob.size, 0) / 1e6).toFixed(1);

  const loeschen = async () => {
    const db = store;
    await stopRecording(sitzung.id);
    await db.audio.where('sitzungId').equals(sitzung.id).delete();
  };

  const umwandeln = async (ersetzen = false) => {
    const db = store;
    setStatus({ art: 'laden', datei: '', prozent: 0 });
    onBusyChange?.(true);
    try {
      // Vorherige manuelle Textkorrekturen müssen vor dem Vergleich gespeichert sein.
      await beforeConvert?.();
      // Der letzte Container-Chunk gehört zur Aufnahme. Nie nur den bisherigen
      // Zwischenstand umwandeln und seine Header vor dem Aufnahmeende löschen.
      await stopRecording(sitzung.id);
      const aktuelleTeile = await db.audio.where('sitzungId').equals(sitzung.id).toArray();
      const audioIds = aktuelleTeile.flatMap((teil) => typeof teil.id === 'number' ? [teil.id] : []);
      const vorhanden = ((await db.docs.get(sitzung.id))?.data as unknown as Sitzung | undefined)?.logbuch?.transkript ?? null;
      if (vorhanden && !ersetzen) throw new Error(l.bestaetigungFehlt);
      // Aufnahmen in zeitlicher Reihenfolge hintereinander; Zeitstempel laufen durch.
      const gruppen = [...new Set(aktuelleTeile.map((teil) => teil.aufnahmeId))]
        .map((id) => aktuelleTeile.filter((t) => t.aufnahmeId === id).sort((a, b) => a.nr - b.nr))
        .sort((a, b) => a[0]!.start.localeCompare(b[0]!.start));
      const stuecke: Float32Array[] = [];
      for (const g of gruppen) stuecke.push(await zu16kMono(new Blob(g.map((t) => t.blob), { type: g[0]!.mime })));
      const laenge = stuecke.reduce((s, x) => s + x.length, 0);
      const audio = new Float32Array(laenge);
      let pos = 0;
      for (const s of stuecke) {
        audio.set(s, pos);
        pos += s.length;
      }
      if (!alive.current) return;
      const worker = new Worker(new URL('../lib/transkription.worker.ts', import.meta.url), { type: 'module' });
      workerRef.current = worker;
      const segmente = await new Promise<{ start: number; ende: number; text: string; sprecher: string | null }[]>((resolve, reject) => {
        worker.onmessage = (ev: MessageEvent<Antwort>) => {
          const a = ev.data;
          if (a.typ === 'laden') setStatus({ art: 'laden', datei: a.datei, prozent: a.prozent });
          if (a.typ === 'laeuft') setStatus({ art: 'rechnet' });
          if (a.typ === 'sprecher') setStatus({ art: 'sprecher', prozent: a.prozent });
          if (a.typ === 'fertig') resolve(a.segmente);
          if (a.typ === 'fehler') reject(new Error(a.meldung));
        };
        worker.onerror = (ev) => reject(new Error(ev.message));
        const n = Number.parseInt(anzahl, 10);
        worker.postMessage({ audio, sprache, sprecher, anzahl: sprecher && n >= 1 && n <= 20 ? n : null }, [audio.buffer]);
      });
      if (!alive.current) return;
      await transkriptSpeichern(db, sitzung.id, audioIds, { sprache, modell: sprecher ? 'Whisper base + pyannote/WeSpeaker (lokal)' : 'Whisper base (lokal)', erstellt: new Date().toISOString(), segmente, sprecher: {} }, vorhanden);
      setStatus({ art: 'fertig' });
    } catch (err) {
      if (alive.current) setStatus({ art: 'fehler', meldung: err instanceof Error ? err.message : String(err) });
    } finally {
      workerRef.current?.terminate();
      workerRef.current = null;
      if (alive.current) onBusyChange?.(false);
    }
  };

  const beschaeftigt = status.art === 'laden' || status.art === 'rechnet' || status.art === 'sprecher';
  return (
    <Section title={l.titel}>
      {teile.length > 0 && <p style={{ marginTop: 0 }}>{fmt(l.aufGeraet, { n: aufnahmen.length, mb })}</p>}
      {teile.length > 0 && (
        <div className="row no-print">
          <label className="field">
            {l.sprache}
            <select value={sprache} onChange={(e) => setSprache(e.target.value as 'german' | 'english')} disabled={beschaeftigt}>
              <option value="german">{l.deutsch}</option>
              <option value="english">{l.englisch}</option>
            </select>
          </label>
          <label className="row" style={{ gap: 6, flexWrap: 'nowrap', alignSelf: 'flex-end' }}>
            <input type="checkbox" checked={sprecher} onChange={(e) => setSprecher(e.target.checked)} disabled={beschaeftigt} style={{ minHeight: 0 }} />
            {l.sprecherErkennen}
          </label>
          {sprecher && (
            <label className="field" style={{ width: 200 }}>
              {l.anzahl}
              <input type="number" min={1} max={20} value={anzahl} onChange={(e) => setAnzahl(e.target.value)} disabled={beschaeftigt} />
            </label>
          )}
          {!beschaeftigt && sitzung.data.logbuch?.transkript ? (
            <ConfirmButton label={l.umwandeln} confirm={l.ersetzen} onConfirm={() => void umwandeln(true)} />
          ) : (
            <button type="button" className="primary" style={{ alignSelf: 'flex-end' }} disabled={beschaeftigt} onClick={() => void umwandeln()}>{l.umwandeln}</button>
          )}
          <span className="grow" />
          {!beschaeftigt && <ConfirmButton label={l.verwerfen} confirm={l.wirklich} onConfirm={() => void loeschen().catch((err: unknown) => setStatus({ art: 'fehler', meldung: err instanceof Error ? err.message : String(err) }))} />}
        </div>
      )}
      <p className="muted" style={{ fontSize: 13 }}>{l.hinweisModell}</p>
      <p role="status" style={{ margin: 0 }}>
        {status.art === 'laden' && fmt(l.laden, { datei: status.datei, prozent: status.prozent })}
        {status.art === 'rechnet' && l.rechnet}
        {status.art === 'sprecher' && fmt(l.sprecherLaeuft, { prozent: status.prozent })}
        {status.art === 'fertig' && <span className="ok">{l.fertig}</span>}
        {status.art === 'fehler' && <span className="warn-text">{fmt(l.fehler, { meldung: status.meldung })}</span>}
      </p>
    </Section>
  );
}
