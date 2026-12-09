import type { Logbuch, Sitzung } from '@slz/shared';
import { useEffect, useRef, useState } from 'react';
import { updateData, useLive, type Doc } from '../lib/docs';
import { ereignis } from '../lib/kampf';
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
    starten: '● Aufnahme', stoppen: '■ Aufnahme beenden', laeuft: 'Aufnahme läuft lokal · {dauer}', keinMikro: 'Kein Mikrofon verfügbar oder Zugriff verweigert.',
    titel: 'Audio-Mitschnitt', aufGeraet: 'Auf diesem Gerät: {n} Aufnahme(n), {mb} MB. Das Audio verlässt dieses Gerät nicht.', umwandeln: 'In Text umwandeln',
    sprache: 'Sprache', deutsch: 'Deutsch', englisch: 'Englisch', laden: 'Lade Sprachmodell: {datei} {prozent} %', rechnet: 'Wandle um … das kann einige Minuten dauern.',
    fertig: 'Transkript erstellt, Audio gelöscht.', fehler: 'Umwandlung fehlgeschlagen: {meldung}', verwerfen: 'Audio löschen', wirklich: 'Wirklich?',
    hinweisModell: 'Das Sprachmodell wird beim ersten Mal vom eigenen Server geladen und danach im Browser vorgehalten.',
    sprecherErkennen: 'Sprecher erkennen (anonym)', anzahl: 'Leute am Tisch (optional, verbessert die Erkennung)', sprecherLaeuft: 'Erkenne Sprecher … {prozent} %',
  },
  en: {
    starten: '● Record', stoppen: '■ Stop recording', laeuft: 'Recording locally · {dauer}', keinMikro: 'No microphone available or access denied.',
    titel: 'Audio recording', aufGeraet: 'On this device: {n} recording(s), {mb} MB. The audio never leaves this device.', umwandeln: 'Convert to text',
    sprache: 'Language', deutsch: 'German', englisch: 'English', laden: 'Loading speech model: {datei} {prozent} %', rechnet: 'Converting … this can take a few minutes.',
    fertig: 'Transcript created, audio deleted.', fehler: 'Conversion failed: {meldung}', verwerfen: 'Delete audio', wirklich: 'Really?',
    hinweisModell: 'The speech model is loaded from your own server the first time and then kept in the browser.',
    sprecherErkennen: 'Detect speakers (anonymous)', anzahl: 'People at the table (optional, improves detection)', sprecherLaeuft: 'Detecting speakers … {prozent} %',
  },
};

const mmss = (sek: number) => `${Math.floor(sek / 60)}:${String(Math.floor(sek % 60)).padStart(2, '0')}`;

function waehleMime(): string {
  const kandidaten = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
  return kandidaten.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ?? '';
}

/** Knopf im Spieltisch. */
export function AufnahmeKnopf({ sitzung }: { sitzung: Doc<Sitzung> }) {
  const l = useT(L);
  const rec = useRef<MediaRecorder | null>(null);
  const [start, setStart] = useState<number | null>(null);
  const [jetzt, setJetzt] = useState(Date.now());
  const [fehler, setFehler] = useState(false);

  useEffect(() => {
    if (start === null) return;
    const t = setInterval(() => setJetzt(Date.now()), 1000);
    return () => clearInterval(t);
  }, [start]);
  useEffect(() => () => rec.current?.stop(), []);

  const starten = async () => {
    setFehler(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      const mime = waehleMime();
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const aufnahmeId = crypto.randomUUID();
      const beginn = new Date().toISOString();
      let nr = 0;
      // Alle 10 Sekunden ein Stück speichern: bricht der Browser ab, ist das meiste schon gesichert.
      r.ondataavailable = (ev) => {
        if (ev.data.size > 0) void store.audio.add({ sitzungId: sitzung.id, aufnahmeId, nr: nr++, start: beginn, mime: r.mimeType || mime, blob: ev.data });
      };
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setStart(null);
        void updateData<Sitzung>(sitzung.id, (s) => ({ ...s, ereignisse: [...s.ereignisse, ereignis('aufnahme', 'Aufnahme beendet')] }));
      };
      r.start(10_000);
      rec.current = r;
      setStart(Date.now());
      void updateData<Sitzung>(sitzung.id, (s) => ({ ...s, ereignisse: [...s.ereignisse, ereignis('aufnahme', 'Aufnahme gestartet')] }));
    } catch {
      setFehler(true);
    }
  };

  return (
    <span className="row" style={{ gap: 8 }}>
      {start === null ? (
        <button type="button" onClick={() => void starten()}>{l.starten}</button>
      ) : (
        <>
          <span className="aufnahme-an" role="status">{fmt(l.laeuft, { dauer: mmss((jetzt - start) / 1000) })}</span>
          <button type="button" onClick={() => rec.current?.stop()}>{l.stoppen}</button>
        </>
      )}
      {fehler && <span className="warn-text" role="alert">{l.keinMikro}</span>}
    </span>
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
export function Aufnahmen({ sitzung, onTranskript }: { sitzung: Doc<Sitzung>; onTranskript(t: NonNullable<Logbuch['transkript']>): void }) {
  const l = useT(L);
  const teile = useLive(() => store.audio.where('sitzungId').equals(sitzung.id).toArray(), [sitzung.id], []);
  const [sprache, setSprache] = useState<'german' | 'english'>('german');
  const [sprecher, setSprecher] = useState(true);
  const [anzahl, setAnzahl] = useState('');
  const [status, setStatus] = useState<Status>({ art: 'leer' });

  if (teile.length === 0 && status.art !== 'fertig') return null;
  const aufnahmen = [...new Set(teile.map((t) => t.aufnahmeId))];
  const mb = (teile.reduce((s, t) => s + t.blob.size, 0) / 1e6).toFixed(1);

  const loeschen = () => store.audio.where('sitzungId').equals(sitzung.id).delete();

  const umwandeln = async () => {
    setStatus({ art: 'laden', datei: '', prozent: 0 });
    try {
      // Aufnahmen in zeitlicher Reihenfolge hintereinander; Zeitstempel laufen durch.
      const gruppen = aufnahmen
        .map((id) => teile.filter((t) => t.aufnahmeId === id).sort((a, b) => a.nr - b.nr))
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
      const worker = new Worker(new URL('../lib/transkription.worker.ts', import.meta.url), { type: 'module' });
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
      worker.terminate();
      onTranskript({ sprache, modell: sprecher ? 'Whisper base + pyannote/WeSpeaker (lokal)' : 'Whisper base (lokal)', erstellt: new Date().toISOString(), segmente, sprecher: {} });
      await loeschen();
      setStatus({ art: 'fertig' });
    } catch (err) {
      setStatus({ art: 'fehler', meldung: err instanceof Error ? err.message : String(err) });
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
          <button type="button" className="primary" style={{ alignSelf: 'flex-end' }} disabled={beschaeftigt} onClick={() => void umwandeln()}>{l.umwandeln}</button>
          <span className="grow" />
          {!beschaeftigt && <ConfirmButton label={l.verwerfen} confirm={l.wirklich} onConfirm={() => void loeschen()} />}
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
