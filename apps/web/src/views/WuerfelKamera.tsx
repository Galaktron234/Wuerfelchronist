import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { mitteln, type Bereich, type Bild } from '../lib/wuerfel/bild';
import { auswerten, lichtPruefen, WurfErkenner, type Ereignis, type GefundenerWuerfel, type Lichthinweis } from '../lib/wuerfel/erkennung';
import {
  bildAusVideo, einstellungenLaden, einstellungenSpeichern, hintergrundLaden, hintergrundSpeichern, kameraWechsel, type KameraEinstellungen,
} from '../lib/wuerfel/kamera';
import { useApp } from '../lib/app-context';
import { fmt, useT } from './ui';

/**
 * Einrichtung der Würfelkamera: Kamera wählen, Schalenbereich festlegen, leere Schale
 * aufnehmen, Größe eines Würfels einmessen und die Erkennung ausprobieren.
 * Alles läuft im Browser; das Kamerabild verlässt das Gerät nicht.
 */

const L = {
  de: {
    titel: 'Würfelkamera', einleitung: 'Eine Kamera schaut von oben in die Würfelschale. Die App erkennt, wann ein Wurf fertig ist, findet und zählt die Würfel. Das Ablesen der Zahlen und die Zuordnung zu Spielern folgen im nächsten Schritt.',
    datenschutz: 'Das Kamerabild bleibt auf diesem Gerät. Gespeichert wird nur ein kleines Bild der leeren Schale, lokal im Browser.',
    kameraHinweis: 'Geeignet ist eine externe USB-Webcam oder ein Handy als Webcam (Continuity Camera am Mac, Handy als Webcam unter Windows 11 oder eine App wie DroidCam). Am besten senkrecht von oben, 30 bis 50 cm über der Schale.',
    starten: 'Kamera starten', stoppen: 'Kamera aus', kamera: 'Kamera', keineKamera: 'Keine Kamera gefunden oder der Zugriff wurde verweigert. Bitte im Browser die Kamera für diese Seite erlauben.',
    schritte: 'Einrichtung', s1: 'Kamera läuft', s2: 'Schalenbereich', s2text: 'Ziehe im Bild einen Rahmen um den Boden der Schale.', ganz: 'Ganzes Bild',
    s3: 'Leere Schale aufnehmen', s3text: 'Schale leeren, Hände weg, dann aufnehmen. Bei anderem Licht neu aufnehmen.', aufnehmen: 'Leere Schale aufnehmen', neuAufnehmen: 'Neu aufnehmen', nimmtAuf: 'Nehme auf …',
    s4: 'Würfelgröße einmessen', s4text: 'Lege genau einen W20 in die Schale und miss ihn ein. Daran erkennt die App, wie viele Würfel sich berühren.', einmessen: 'Einen W20 einmessen',
    erledigt: 'erledigt', offen: 'offen', empfindlichkeit: 'Empfindlichkeit', empfHinweis: 'Höher, wenn Würfel übersehen werden; niedriger, wenn Schatten oder Flecken als Würfel gelten.',
    bereichGenau: 'Bereich genau einstellen (in %)', links: 'Links', oben: 'Oben', breite: 'Breite', hoehe: 'Höhe',
    aufgenommen: 'Leere Schale aufgenommen.', eingemessen: 'Würfelgröße eingemessen.', genauEiner: 'Bitte genau einen Würfel in die Schale legen (gefunden: {n}).', erstLeer: 'Bitte zuerst die leere Schale aufnehmen.',
    handWeg: 'Etwas ragt über den Rand des Bereichs. Hände aus der Schale nehmen.',
    statusOhne: 'Nimm zuerst die leere Schale auf.', statusBereit: 'Bereit. Würfle in die Schale.', statusBewegung: 'Bewegung …', statusHand: 'Etwas ragt in die Schale (eine Hand?). Ich warte, bis es weg ist.',
    statusLeer: 'Schale ist leer.', statusWurf: '{n} Würfel erkannt', davonNeu: ', davon {n} neu', unsicher: 'Anzahl unsicher, bitte prüfen', groesse: 'Die Kamera liefert ein anderes Bildformat als bei der Aufnahme. Bitte die leere Schale neu aufnehmen.',
    dunkel: 'Das Bild ist sehr dunkel. Mehr Licht über der Schale hilft.', hell: 'Das Bild ist überbelichtet. Weniger direktes Licht hilft.',
    wuerfe: 'Zuletzt erkannt', keineWuerfe: 'Noch nichts erkannt.', wurfLabel: 'Wurf um {zeit}: {n} Würfel', liegtNoch: 'lag schon', vorschau: 'Kamerabild mit erkannten Würfeln', vorschauStatus: 'Kamerabild: {status}',
    aus: 'Die Kamera ist aus.', kameraGewechselt: 'Kamera gewechselt. Bitte Schalenbereich, leere Schale und Würfelgröße neu einrichten.',
  },
  en: {
    titel: 'Dice camera', einleitung: 'A camera looks down into the dice tray. The app recognises when a roll is finished and finds and counts the dice. Reading the numbers and assigning dice to players follow in the next step.',
    datenschutz: 'The camera image stays on this device. Only a small picture of the empty tray is stored, locally in the browser.',
    kameraHinweis: 'Use an external USB webcam or a phone as a webcam (Continuity Camera on a Mac, phone as webcam on Windows 11, or an app such as DroidCam). Ideally straight down, 30 to 50 cm above the tray.',
    starten: 'Start camera', stoppen: 'Camera off', kamera: 'Camera', keineKamera: 'No camera found or access was denied. Please allow the camera for this site in your browser.',
    schritte: 'Setup', s1: 'Camera running', s2: 'Tray area', s2text: 'Drag a frame around the floor of the tray in the picture.', ganz: 'Whole picture',
    s3: 'Capture the empty tray', s3text: 'Empty the tray, hands away, then capture. Capture again when the light changes.', aufnehmen: 'Capture empty tray', neuAufnehmen: 'Capture again', nimmtAuf: 'Capturing …',
    s4: 'Measure die size', s4text: 'Put exactly one d20 in the tray and measure it. This lets the app count dice that touch each other.', einmessen: 'Measure one d20',
    erledigt: 'done', offen: 'open', empfindlichkeit: 'Sensitivity', empfHinweis: 'Higher if dice are missed; lower if shadows or stains count as dice.',
    bereichGenau: 'Set area precisely (in %)', links: 'Left', oben: 'Top', breite: 'Width', hoehe: 'Height',
    aufgenommen: 'Empty tray captured.', eingemessen: 'Die size measured.', genauEiner: 'Please put exactly one die in the tray (found: {n}).', erstLeer: 'Please capture the empty tray first.',
    handWeg: 'Something reaches over the edge of the area. Take your hands out of the tray.',
    statusOhne: 'Capture the empty tray first.', statusBereit: 'Ready. Roll into the tray.', statusBewegung: 'Movement …', statusHand: 'Something reaches into the tray (a hand?). Waiting until it is gone.',
    statusLeer: 'Tray is empty.', statusWurf: '{n} dice found', davonNeu: ', {n} of them new', unsicher: 'count uncertain, please check', groesse: 'The camera delivers a different picture format than when capturing. Please capture the empty tray again.',
    dunkel: 'The picture is very dark. More light above the tray helps.', hell: 'The picture is overexposed. Less direct light helps.',
    wuerfe: 'Recently found', keineWuerfe: 'Nothing found yet.', wurfLabel: 'Roll at {zeit}: {n} dice', liegtNoch: 'already there', vorschau: 'Camera picture with found dice', vorschauStatus: 'Camera picture: {status}',
    aus: 'The camera is off.', kameraGewechselt: 'Camera changed. Please set up the tray area, empty tray and die size again.',
  },
};
type Lx = (typeof L)['de'];

type Status =
  | { typ: 'ohne' }
  | { typ: 'groesse' }
  | { typ: 'bereit' }
  | { typ: 'bewegung' }
  | { typ: 'hand' }
  | { typ: 'leer' }
  | { typ: 'wurf'; n: number; neu: number; unsicher: boolean };

interface WurfEintrag {
  id: number;
  zeit: Date;
  unsicher: boolean;
  wuerfel: { farbe: string; bild: string; liegtNoch: boolean }[];
}

const ANZEIGE_BREITE = 640;
const MIN_BEREICH = 0.05;

function statusText(s: Status, l: Lx): string {
  switch (s.typ) {
    case 'ohne': return l.statusOhne;
    case 'groesse': return l.groesse;
    case 'bereit': return l.statusBereit;
    case 'bewegung': return l.statusBewegung;
    case 'hand': return l.statusHand;
    case 'leer': return l.statusLeer;
    case 'wurf': return fmt(l.statusWurf, { n: s.n }) + (s.neu < s.n ? fmt(l.davonNeu, { n: s.neu }) : '') + (s.unsicher ? ` · ${l.unsicher}` : '');
  }
}

const rgb = (w: GefundenerWuerfel) => `rgb(${w.farbe.r}, ${w.farbe.g}, ${w.farbe.b})`;

/** Ausschnitte der Würfel aus dem Kamerabild in voller Auflösung, als kleine Vorschaubilder. */
function ausschnitte(video: HTMLVideoElement, wuerfel: GefundenerWuerfel[]): string[] {
  const vw = video.videoWidth, vh = video.videoHeight;
  const quelle = document.createElement('canvas');
  quelle.width = vw;
  quelle.height = vh;
  quelle.getContext('2d')?.drawImage(video, 0, 0);
  return wuerfel.map((w) => {
    const rand = 0.25;
    const sx = Math.max(0, (w.rahmen.x - w.rahmen.b * rand) * vw), sy = Math.max(0, (w.rahmen.y - w.rahmen.h * rand) * vh);
    const sb = Math.min(vw - sx, w.rahmen.b * (1 + 2 * rand) * vw), sh = Math.min(vh - sy, w.rahmen.h * (1 + 2 * rand) * vh);
    const c = document.createElement('canvas');
    c.width = 72;
    c.height = 72;
    c.getContext('2d')?.drawImage(quelle, sx, sy, sb, sh, 0, 0, 72, 72);
    return c.toDataURL('image/jpeg', 0.8);
  });
}

export function WuerfelKameraView() {
  const l = useT(L);
  const { locale } = useApp();
  const [e, setE] = useState<KameraEinstellungen>(einstellungenLaden);
  const [hintergrund, setHintergrund] = useState<Bild | null>(null);
  const [geraete, setGeraete] = useState<MediaDeviceInfo[]>([]);
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState(false);
  const [status, setStatus] = useState<Status>({ typ: 'ohne' });
  const [licht, setLicht] = useState<Lichthinweis>(null);
  const [wuerfe, setWuerfe] = useState<WurfEintrag[]>([]);
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);
  const [sammelt, setSammelt] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const anzeigeRef = useRef<HTMLCanvasElement>(null);
  const kleinRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const erkennerRef = useRef<WurfErkenner | null>(null);
  const rahmenRef = useRef<GefundenerWuerfel[]>([]);
  const letztesBild = useRef<Bild | null>(null);
  const sammlung = useRef<Bild[] | null>(null);
  const ziehen = useRef<{ x: number; y: number; bis: { x: number; y: number } } | null>(null);
  const eRef = useRef(e);
  const kameraAnfrage = useRef(0);
  const kalibrierungVersion = useRef(0);
  eRef.current = e;
  const lRef = useRef(l);
  lRef.current = l;

  const speichern = useCallback((next: KameraEinstellungen) => {
    einstellungenSpeichern(next);
    setE(next);
  }, []);

  useEffect(() => {
    const version = kalibrierungVersion.current;
    void hintergrundLaden().then((h) => {
      if (version !== kalibrierungVersion.current) return;
      setHintergrund(h);
      if (h) setStatus({ typ: 'bereit' });
    });
  }, []);

  // Neuer Erkenner für eine neue leere Schale; geänderte Einstellungen übernimmt der bestehende.
  useEffect(() => {
    erkennerRef.current = hintergrund ? new WurfErkenner(hintergrund, eRef.current) : null;
    rahmenRef.current = [];
  }, [hintergrund]);
  useEffect(() => {
    erkennerRef.current?.einstellen(e);
  }, [e]);

  const stoppen = useCallback(() => {
    kameraAnfrage.current++;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setLaeuft(false);
  }, []);
  useEffect(() => () => {
    kameraAnfrage.current++;
    streamRef.current?.getTracks().forEach((t) => t.stop());
  }, []);

  const starten = async (geraetId: string | null) => {
    const anfrage = ++kameraAnfrage.current;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    setLaeuft(false);
    setFehler(false);
    const groesse = { width: { ideal: 1280 }, height: { ideal: 720 } };
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: geraetId ? { ...groesse, deviceId: { exact: geraetId } } : groesse });
    } catch {
      try {
        // Gespeicherte Kamera nicht mehr da: irgendeine nehmen.
        if (!geraetId) throw new Error('keine');
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: groesse });
      } catch {
        if (anfrage !== kameraAnfrage.current) return;
        setFehler(true);
        setLaeuft(false);
        return;
      }
    }
    if (anfrage !== kameraAnfrage.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    streamRef.current = stream;
    const video = videoRef.current;
    if (video) {
      video.srcObject = stream;
      await video.play().catch(() => undefined);
    }
    const liste = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    if (anfrage !== kameraAnfrage.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    setGeraete(liste);
    const aktiv = stream.getVideoTracks()[0]?.getSettings().deviceId ?? null;
    if (aktiv !== eRef.current.geraetId) {
      kalibrierungVersion.current++;
      const next = kameraWechsel(eRef.current, aktiv);
      eRef.current = next;
      speichern(next);
      erkennerRef.current = null;
      rahmenRef.current = [];
      letztesBild.current = null;
      sammlung.current = null;
      setSammelt(false);
      setHintergrund(null);
      setWuerfe([]);
      setStatus({ typ: 'ohne' });
      setMeldung({ ok: false, text: lRef.current.kameraGewechselt });
      await hintergrundSpeichern(null);
    }
    if (anfrage !== kameraAnfrage.current) return;
    setLaeuft(true);
  };

  const verarbeiten = useCallback((ev: Ereignis) => {
    if (ev.typ === 'bewegung') {
      rahmenRef.current = [];
      setStatus({ typ: 'bewegung' });
    } else if (ev.typ === 'hand') {
      setStatus({ typ: 'hand' });
    } else if (ev.typ === 'leer') {
      rahmenRef.current = [];
      setStatus({ typ: 'leer' });
    } else {
      const { wuerfel, anzahlUnsicher } = ev.auswertung;
      rahmenRef.current = wuerfel;
      const neu = wuerfel.filter((w) => !w.liegtNoch).length;
      setStatus({ typ: 'wurf', n: wuerfel.length, neu, unsicher: anzahlUnsicher });
      const video = videoRef.current;
      const bilder = video ? ausschnitte(video, wuerfel) : [];
      setWuerfe((alt) => [
        { id: Date.now() + Math.random(), zeit: new Date(), unsicher: anzahlUnsicher, wuerfel: wuerfel.map((w, i) => ({ farbe: rgb(w), bild: bilder[i] ?? '', liegtNoch: w.liegtNoch })) },
        ...alt,
      ].slice(0, 8));
    }
  }, []);

  const zeichnen = useCallback(() => {
    const video = videoRef.current, c = anzeigeRef.current;
    if (!video || !c || !video.videoWidth) return;
    const breite = ANZEIGE_BREITE, hoehe = Math.round((video.videoHeight / video.videoWidth) * breite);
    if (c.width !== breite || c.height !== hoehe) {
      c.width = breite;
      c.height = hoehe;
    }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, breite, hoehe);
    const z = ziehen.current;
    const b: Bereich = z
      ? { x: Math.min(z.x, z.bis.x), y: Math.min(z.y, z.bis.y), b: Math.abs(z.bis.x - z.x), h: Math.abs(z.bis.y - z.y) }
      : eRef.current.bereich;
    const bx = b.x * breite, by = b.y * hoehe, bb = b.b * breite, bh = b.h * hoehe;
    // Außerhalb des Schalenbereichs abdunkeln.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(0, 0, breite, by);
    ctx.fillRect(0, by + bh, breite, hoehe - by - bh);
    ctx.fillRect(0, by, bx, bh);
    ctx.fillRect(bx + bb, by, breite - bx - bb, bh);
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, bb, bh);
    ctx.setLineDash([]);
    if (z) return;
    rahmenRef.current.forEach((w, i) => {
      const x = w.rahmen.x * breite, y = w.rahmen.y * hoehe, rb = w.rahmen.b * breite, rh = w.rahmen.h * hoehe;
      ctx.lineWidth = w.liegtNoch ? 2 : 3;
      ctx.setLineDash(w.liegtNoch ? [5, 4] : []);
      ctx.strokeStyle = w.liegtNoch ? '#d0d0d0' : '#ffd23f';
      ctx.strokeRect(x - 3, y - 3, rb + 6, rh + 6);
      ctx.setLineDash([]);
      ctx.fillStyle = w.liegtNoch ? '#d0d0d0' : '#ffd23f';
      ctx.beginPath();
      ctx.arc(x - 3, y - 3, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1b1b1b';
      ctx.font = 'bold 13px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), x - 3, y - 2);
    });
  }, []);

  // Bildschleife: etwa zehn Bilder pro Sekunde reichen, um das Wurfende zu erkennen.
  useEffect(() => {
    if (!laeuft) return;
    if (!kleinRef.current) kleinRef.current = document.createElement('canvas');
    let lichtZeit = 0;
    const id = setInterval(() => {
      const video = videoRef.current;
      if (!video || !kleinRef.current) return;
      const bild = bildAusVideo(video, kleinRef.current);
      if (!bild) return;
      letztesBild.current = bild;
      const jetzt = performance.now();
      if (sammlung.current) {
        sammlung.current.push(bild);
        if (sammlung.current.length >= 10) {
          const leer = mitteln(sammlung.current);
          sammlung.current = null;
          setSammelt(false);
          void hintergrundSpeichern(leer);
          setHintergrund(leer);
          setStatus({ typ: 'bereit' });
          setMeldung({ ok: true, text: lRef.current.aufgenommen });
        }
      }
      const er = erkennerRef.current;
      if (er) {
        const hg = er.aktuellerHintergrund;
        if (hg.breite !== bild.breite || hg.hoehe !== bild.hoehe) setStatus((s) => (s.typ === 'groesse' ? s : { typ: 'groesse' }));
        else {
          const ev = er.bild(bild, jetzt);
          if (ev) verarbeiten(ev);
        }
      }
      if (jetzt - lichtZeit > 1000) {
        lichtZeit = jetzt;
        const h = lichtPruefen(bild, eRef.current.bereich).hinweis;
        setLicht((alt) => (alt === h ? alt : h));
      }
      zeichnen();
    }, 100);
    return () => clearInterval(id);
  }, [laeuft, verarbeiten, zeichnen]);

  const leerAufnehmen = () => {
    setMeldung(null);
    sammlung.current = [];
    setSammelt(true);
  };

  const einmessen = () => {
    setMeldung(null);
    const bild = letztesBild.current;
    const hg = erkennerRef.current?.aktuellerHintergrund ?? hintergrund;
    if (!bild || !hg || hg.breite !== bild.breite || hg.hoehe !== bild.hoehe) return setMeldung({ ok: false, text: l.erstLeer });
    const a = auswerten(bild, hg, { ...e, wuerfelFlaeche: null });
    if (a.randBeruehrt) return setMeldung({ ok: false, text: l.handWeg });
    if (a.wuerfel.length !== 1) return setMeldung({ ok: false, text: fmt(l.genauEiner, { n: a.wuerfel.length }) });
    speichern({ ...e, wuerfelFlaeche: a.wuerfel[0]!.flaeche });
    setMeldung({ ok: true, text: l.eingemessen });
  };

  const relativ = (ev: ReactPointerEvent<HTMLCanvasElement>) => {
    const r = ev.currentTarget.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)) };
  };
  const ziehStart = (ev: ReactPointerEvent<HTMLCanvasElement>) => {
    const p = relativ(ev);
    ev.currentTarget.setPointerCapture(ev.pointerId);
    ziehen.current = { ...p, bis: p };
  };
  const ziehWeiter = (ev: ReactPointerEvent<HTMLCanvasElement>) => {
    if (ziehen.current) ziehen.current.bis = relativ(ev);
  };
  const ziehEnde = () => {
    const z = ziehen.current;
    ziehen.current = null;
    if (!z) return;
    const b: Bereich = { x: Math.min(z.x, z.bis.x), y: Math.min(z.y, z.bis.y), b: Math.abs(z.bis.x - z.x), h: Math.abs(z.bis.y - z.y) };
    if (b.b >= MIN_BEREICH && b.h >= MIN_BEREICH) speichern({ ...e, bereich: b });
  };
  const bereichFeld = (feld: keyof Bereich, wert: string) => {
    const v = Math.min(100, Math.max(0, Number(wert))) / 100;
    if (Number.isNaN(v)) return;
    const b = { ...e.bereich, [feld]: v };
    b.b = Math.max(MIN_BEREICH, Math.min(1 - b.x, b.b));
    b.h = Math.max(MIN_BEREICH, Math.min(1 - b.y, b.h));
    speichern({ ...e, bereich: b });
  };

  const bereichGesetzt = e.bereich.b < 1 || e.bereich.h < 1;
  const Schritt = ({ fertig, titel }: { fertig: boolean; titel: string }) => (
    <strong>
      <span aria-hidden="true">{fertig ? '✓ ' : '○ '}</span>
      {titel} <span className="sr-only">({fertig ? l.erledigt : l.offen})</span>
    </strong>
  );

  return (
    <>
      <div className="row">
        <h1 className="grow">{l.titel}</h1>
        {laeuft ? (
          <button type="button" onClick={stoppen}>{l.stoppen}</button>
        ) : (
          <button type="button" className="primary" onClick={() => void starten(e.geraetId)}>{l.starten}</button>
        )}
      </div>
      <p className="muted" style={{ margin: 0 }}>{l.einleitung} {l.datenschutz}</p>
      {fehler && <p className="warn" role="alert">{l.keineKamera}</p>}
      <div className="kamera-raster">
        <div className="kamera-bild">
          <video ref={videoRef} muted playsInline className="sr-only" aria-hidden="true" />
          {laeuft ? (
            <canvas
              ref={anzeigeRef}
              className="kamera-vorschau"
              role="img"
              aria-label={fmt(l.vorschauStatus, { status: statusText(status, l) })}
              onPointerDown={ziehStart}
              onPointerMove={ziehWeiter}
              onPointerUp={ziehEnde}
              onPointerCancel={() => { ziehen.current = null; }}
            />
          ) : (
            <div className="kamera-aus muted">
              <p>{l.aus}</p>
              <p>{l.kameraHinweis}</p>
            </div>
          )}
          {laeuft && <p className="kamera-status" role="status" aria-live="polite">{statusText(status, l)}</p>}
          {laeuft && licht && <p className="warn-text" role="status">{licht === 'dunkel' ? l.dunkel : l.hell}</p>}
        </div>
        <section className="panel kamera-schritte" aria-label={l.schritte}>
          <h3 style={{ marginTop: 0 }}>{l.schritte}</h3>
          <ol>
            <li>
              <Schritt fertig={laeuft} titel={l.s1} />
              {geraete.length > 0 && (
                <label className="field">
                  {l.kamera}
                  <select value={e.geraetId ?? geraete[0]?.deviceId ?? ''} onChange={(ev) => void starten(ev.target.value || null)}>
                    {geraete.map((g, i) => <option key={g.deviceId || i} value={g.deviceId}>{g.label || `${l.kamera} ${i + 1}`}</option>)}
                  </select>
                </label>
              )}
            </li>
            <li>
              <Schritt fertig={bereichGesetzt} titel={l.s2} />
              <span className="muted">{l.s2text}</span>
              <div className="row" style={{ gap: 8 }}>
                <button type="button" onClick={() => speichern({ ...e, bereich: { x: 0, y: 0, b: 1, h: 1 } })} disabled={!bereichGesetzt}>{l.ganz}</button>
              </div>
              <details>
                <summary>{l.bereichGenau}</summary>
                <div className="row" style={{ gap: 8 }}>
                  {([['x', l.links], ['y', l.oben], ['b', l.breite], ['h', l.hoehe]] as const).map(([k, name]) => (
                    <label key={k} className="field" style={{ width: 80 }}>
                      {name}
                      <input type="number" min={0} max={100} value={Math.round(e.bereich[k] * 100)} onChange={(ev) => bereichFeld(k, ev.target.value)} />
                    </label>
                  ))}
                </div>
              </details>
            </li>
            <li>
              <Schritt fertig={!!hintergrund} titel={l.s3} />
              <span className="muted">{l.s3text}</span>
              <div>
                <button type="button" className={hintergrund ? undefined : 'primary'} disabled={!laeuft || sammelt} onClick={leerAufnehmen}>
                  {sammelt ? l.nimmtAuf : hintergrund ? l.neuAufnehmen : l.aufnehmen}
                </button>
              </div>
            </li>
            <li>
              <Schritt fertig={!!e.wuerfelFlaeche} titel={l.s4} />
              <span className="muted">{l.s4text}</span>
              <div>
                <button type="button" className={e.wuerfelFlaeche || !hintergrund ? undefined : 'primary'} disabled={!laeuft || !hintergrund} onClick={einmessen}>{l.einmessen}</button>
              </div>
            </li>
          </ol>
          <label className="field">
            {l.empfindlichkeit}
            <input type="range" min={15} max={60} step={1} value={75 - e.farbSchwelle} onChange={(ev) => speichern({ ...e, farbSchwelle: 75 - Number(ev.target.value) })} />
          </label>
          <span className="muted" style={{ fontSize: 13 }}>{l.empfHinweis}</span>
          {meldung && <p className={meldung.ok ? 'ok' : 'warn-text'} role="status">{meldung.text}</p>}
        </section>
      </div>
      <section className="panel">
        <h3 style={{ marginTop: 0 }}>{l.wuerfe}</h3>
        {wuerfe.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>{l.keineWuerfe}</p>
        ) : (
          <ul className="wurf-liste">
            {wuerfe.map((w) => {
              const zeit = w.zeit.toLocaleTimeString(locale === 'de' ? 'de-DE' : 'en-GB');
              return (
                <li key={w.id} aria-label={fmt(l.wurfLabel, { zeit, n: w.wuerfel.length })}>
                  <span className="muted">{zeit}</span>
                  <strong>{w.wuerfel.length} ×</strong>
                  {w.wuerfel.map((x, i) => (
                    <span key={i} className={`wurf-wuerfel${x.liegtNoch ? ' alt' : ''}`} title={x.liegtNoch ? l.liegtNoch : undefined}>
                      {x.bild && <img src={x.bild} alt="" width={48} height={48} />}
                      <span className="farbpunkt" style={{ background: x.farbe }} aria-hidden="true" />
                    </span>
                  ))}
                  {w.unsicher && <span className="warn-text">{l.unsicher}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
