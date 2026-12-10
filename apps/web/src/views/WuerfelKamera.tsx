import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { Bereich } from '../lib/wuerfel/bild';
import { labZuCss } from '../lib/wuerfel/farbe';
import { bekannteWerte, gueltigeSeiten, WUERFEL_ARTEN, type WuerfelArt } from '../lib/wuerfel/lesen';
import { aehnlichePaare, neuerSatz, type WuerfelSatz } from '../lib/wuerfel/saetze';
import { artLabel, gueltigerWert, w100Wert, wurfText } from '../lib/wuerfel/werte';
import { leseBestaetigteWuerfe, verwerfeWurf } from '../lib/wuerfel/wuerfe';
import {
  anlernSatzWaehlen, initialisiereKamera, kameraEinstellen, korrigiereKameraWuerfel,
  leereSchaleAufnehmen, modellNeuVersuchen, loescheWuerfelSatz, speichereWuerfelSatz, starteKamera, stopKamera,
  uebernehmeKameraGruppe, useKamera, verwerfeKameraWurf, wuerfelEinmessen,
  type KameraSnapshot, type KameraWuerfel, type KameraWurf,
} from '../lib/wuerfel/laufzeit';
import { useApp } from '../lib/app-context';
import { useAktiveSitzung } from '../lib/kampf';
import { useDocs, useLive } from '../lib/docs';
import type { Sitzung } from '@wuerfelchronist/shared';
import { store } from '../lib/store';
import { ConfirmButton, fmt, useT } from './ui';
import './WuerfelKamera.css';
import { GlobaleMusterStatus, MusterAktionen } from './GlobaleWuerfelmuster';

const L = {
  de: {
    titel: 'Würfelkamera', einleitung: 'Die Kamera schlägt Würfelart und Wert mit vortrainierten Modellen vor. Persönliche Würfelsätze sind optional. Prüfe jeden Wurf und bestätige ihn, bevor er am Spieltisch verwendet wird.',
    modell: 'Vortrainierte Erkennung (dieCamera)', modellWartet: 'Lädt beim ersten ruhigen Wurf (ca. 183 MB Modelldaten).', modellLaedt: 'Modell wird geladen und initialisiert …', modellLiest: 'Würfel werden gelesen …', modellBereit: 'Vortrainierte Erkennung bereit.', modellFehler: 'Modell nicht verfügbar. Persönliche und globale Muster bleiben nutzbar.', modellRetry: 'Beim nächsten Wurf erneut versuchen', modellVorschlag: 'Modellvorschlag – bitte prüfen',
    datenschutz: 'Bildverarbeitung und persönliche Würfelsätze bleiben auf diesem Gerät. Gemeinsame Merkmale werden nur nach deiner ausdrücklichen Zustimmung übertragen. Nur bestätigte Werte gelangen ins Logbuch. Die Kamera läuft beim Seitenwechsel weiter.',
    kameraHinweis: 'Externe USB-Webcam oder Handy als Webcam, möglichst senkrecht über der Schale und bei gleichmäßigem Licht.',
    starten: 'Kamera starten', startet: 'Kamera startet …', stoppen: 'Kamera aus', kamera: 'Kamera', kameraFehler: 'Die Kamera konnte nicht geöffnet oder verarbeitet werden. Prüfe Kamera und Browserberechtigung.',
    aus: 'Die Kamera ist aus.', schritte: 'Einrichtung', s1: 'Kamera', s2: 'Schalenbereich', s2text: 'Ziehe im Bild einen Rahmen um den Boden der Schale.', ganz: 'Ganzes Bild',
    s3: 'Leere Schale aufnehmen', s3text: 'Schale leeren, Hände weg, dann aufnehmen. Bei anderem Licht neu aufnehmen.', aufnehmen: 'Leere Schale aufnehmen', neuAufnehmen: 'Neu aufnehmen', nimmtAuf: 'Nehme auf …',
    s4: 'Würfelgröße einmessen', s4text: 'Lege genau einen Würfel in die Schale. Weitere Größen lernt die App mit den Würfelsätzen.', einmessen: 'Einen Würfel einmessen',
    erledigt: 'erledigt', offen: 'offen', empfindlichkeit: 'Empfindlichkeit', empfHinweis: 'Höher, wenn Würfel übersehen werden; niedriger, wenn Schatten oder Flecken als Würfel gelten.',
    bereichGenau: 'Bereich genau einstellen (in %)', links: 'Links', oben: 'Oben', breite: 'Breite', hoehe: 'Höhe',
    aufgenommen: 'Leere Schale aufgenommen.', eingemessen: 'Würfelgröße eingemessen.', genauEiner: 'Bitte genau einen Würfel in die Schale legen (gefunden: {n}).', erstLeer: 'Bitte zuerst die leere Schale aufnehmen.',
    handWeg: 'Etwas ragt über den Schalenrand. Hände aus der Schale nehmen.', statusOhne: 'Nimm zuerst die leere Schale auf.', statusBereit: 'Bereit. Würfle in die Schale.',
    statusBewegung: 'Bewegung …', statusHand: 'Etwas ragt in die Schale. Ich warte, bis es weg ist.', statusLeer: 'Schale ist leer.', statusWurf: '{n} Würfel erkannt',
    groesse: 'Das Bildformat hat sich geändert. Bitte die leere Schale neu aufnehmen.', dunkel: 'Das Bild ist sehr dunkel. Mehr Licht hilft.', hell: 'Das Bild ist überbelichtet. Weniger direktes Licht hilft.',
    vorschauStatus: 'Kamerabild: {status}', kameraGewechselt: 'Kamera gewechselt. Bitte Schalenbereich, leere Schale und Würfelgröße neu einrichten. Alte Würfelsätze müssen für diese Kamera neu angelernt werden.',
    voll: 'Acht Würfe warten auf Prüfung. Bestätige oder verwirf sie, bevor du weiterwürfelst.',
    saetze: 'Würfel der Spieler', satzNeu: 'Würfelsatz anlegen', satzAendern: 'Würfelsatz speichern', spieler: 'Spieler', held: 'Held', ohneHeld: 'ohne Held', art: 'Würfelart', anzahl: 'Anzahl', bezeichnung: 'Bezeichnung',
    bearbeiten: 'Bearbeiten', entfernen: 'Entfernen', wirklich: 'Wirklich entfernen?', abbrechen: 'Abbrechen', anlernen: 'Anlernen', anlernenEnde: 'Anlernen beenden',
    anlernHinweis: 'Lege die Würfel dieses Satzes einzeln oder nebeneinander in die Schale. Trage ihre sichtbaren Werte ein und übernimm sie. Wiederhole das für alle Seiten und unterschiedliche Drehungen. Beim W4 gelten die gemeinsam lesbaren Zahlen an der Spitze bzw. Basis; prüfe ihn besonders sorgfältig.',
    bekannte: 'Seiten bekannt {n}/{max}', fehlen: 'Noch nicht angelernt', andereKamera: 'Für diese Kamera neu anlernen. Alte Muster und Farbmessungen werden dabei ersetzt.',
    farbWarnung: 'Ähnliche Farben: {a} und {b}. Lege die Würfel auseinander und prüfe die Zuordnung.', satzLeer: 'Noch keine Würfelsätze. Lege für jeden Spieler und jede Würfelart einen Satz an.',
    wuerfe: 'Wurfprotokoll', keineWuerfe: 'Keine Würfe zur Bestätigung.', ungeprueft: 'Bitte prüfen', vorschlag: 'Passender Vorschlag', liegtNoch: 'lag schon', auslassen: 'Auslassen',
    unbekannt: 'ohne Würfelsatz', wert: 'Wert', sicher: 'Erkennung passend', unsicher: 'Anzahl oder Zuordnung unsicher. Lege Würfel auseinander und prüfe alle Angaben.',
    uebernehmen: 'Bestätigen', lernen: 'Muster übernehmen', verwerfen: 'Wurf verwerfen', gruppe: 'Wurf für {spieler}', spielerFehlt: 'Spieler fehlt',
    w100: 'Als W100-Paar bestätigen', w100Hinweis: 'Genau ein W10-Zehnerwürfel und ein W10 desselben Spielers. Aufgedruckte 0 des Einerwürfels als 10 eintragen; 00 + 0 ergibt 100.',
    zehnerWahl: 'Zehnerwürfel für W100', einerWahl: 'Einerwürfel für W100', waehlen: 'Bitte wählen', paarBestaetigen: 'W100-Paar bestätigen', restHinweis: 'Weitere Würfel bleiben einzeln zur Bestätigung erhalten.',
    ausgelassenHinweis: 'Ausgelassene neue Würfel bleiben zur späteren Prüfung erhalten. Mit „Wurf verwerfen“ entfernst du den verbleibenden Wurf.', keinNachlernen: 'Für eine andere Kamera angelernt. Diese Bestätigung ändert die alten Muster nicht.',
    w10Hinweis: 'W10: Aufgedruckte 0 als 10 eintragen. Zehnerwürfel: 00 als 0.', bestaetigte: 'Bestätigte Würfe', bestaetigteLeer: 'Noch keine bestätigten Würfe.', verwendet: 'übernommen', verworfen: 'verworfen', bereit: 'am Spieltisch verfügbar', andererSpielabend: 'anderer Spielabend',
    verwirfVorschlag: 'Vorschlag verwerfen', ueberzahl: 'Mehr Würfel erkannt als für diesen Satz registriert.', laufend: 'Würfelkamera läuft', offeneWuerfe: '{n} Würfe prüfen', zurKamera: 'Würfelkamera öffnen',
    stopHinweis: 'Kamera aus verwirft noch unbestätigte Bilder. Bestätigte Werte bleiben erhalten.', lernend: 'Anlernen: {name}', gespeichert: 'Gespeichert.', fehler: 'Speichern fehlgeschlagen: {meldung}',
  },
  en: {
    titel: 'Dice camera', einleitung: 'The camera suggests die types and values with pretrained models. Personal dice sets are optional. Check and confirm each roll before using it at the table.',
    modell: 'Pretrained recognition (dieCamera)', modellWartet: 'Loads on the first settled roll (approx. 183 MB of model data).', modellLaedt: 'Loading and initializing model …', modellLiest: 'Reading dice …', modellBereit: 'Pretrained recognition ready.', modellFehler: 'Model unavailable. Personal and shared templates remain available.', modellRetry: 'Retry on next roll', modellVorschlag: 'Model suggestion – check the result',
    datenschutz: 'Image processing and personal dice sets stay on this device. Shared descriptors are sent only with your explicit consent. Only confirmed values enter the journal. The camera keeps running when you change pages.',
    kameraHinweis: 'Use an external USB webcam or phone as a webcam, preferably straight above the tray in even light.',
    starten: 'Start camera', startet: 'Starting camera …', stoppen: 'Camera off', kamera: 'Camera', kameraFehler: 'The camera could not be opened or processed. Check the camera and browser permission.',
    aus: 'The camera is off.', schritte: 'Setup', s1: 'Camera', s2: 'Tray area', s2text: 'Drag a rectangle around the floor of the tray.', ganz: 'Whole picture',
    s3: 'Capture the empty tray', s3text: 'Empty the tray, remove your hands, then capture. Capture again when lighting changes.', aufnehmen: 'Capture empty tray', neuAufnehmen: 'Capture again', nimmtAuf: 'Capturing …',
    s4: 'Measure die size', s4text: 'Put exactly one die in the tray. The app learns additional sizes with each dice set.', einmessen: 'Measure one die',
    erledigt: 'done', offen: 'open', empfindlichkeit: 'Sensitivity', empfHinweis: 'Higher if dice are missed; lower if shadows or marks count as dice.',
    bereichGenau: 'Set area precisely (in %)', links: 'Left', oben: 'Top', breite: 'Width', hoehe: 'Height',
    aufgenommen: 'Empty tray captured.', eingemessen: 'Die size measured.', genauEiner: 'Please put exactly one die in the tray (found: {n}).', erstLeer: 'Capture the empty tray first.',
    handWeg: 'Something crosses the tray edge. Remove your hands.', statusOhne: 'Capture the empty tray first.', statusBereit: 'Ready. Roll into the tray.',
    statusBewegung: 'Movement …', statusHand: 'Something extends into the tray. Waiting for it to leave.', statusLeer: 'Tray is empty.', statusWurf: '{n} dice found',
    groesse: 'The picture format changed. Capture the empty tray again.', dunkel: 'The picture is dark. More light helps.', hell: 'The picture is overexposed. Less direct light helps.',
    vorschauStatus: 'Camera picture: {status}', kameraGewechselt: 'Camera changed. Set up the tray area, empty tray and die size again. Previous dice sets need retraining for this camera.',
    voll: 'Eight rolls are waiting. Confirm or discard them before rolling again.',
    saetze: 'Player dice', satzNeu: 'Add dice set', satzAendern: 'Save dice set', spieler: 'Player', held: 'Hero', ohneHeld: 'no hero', art: 'Die type', anzahl: 'Count', bezeichnung: 'Label',
    bearbeiten: 'Edit', entfernen: 'Remove', wirklich: 'Really remove?', abbrechen: 'Cancel', anlernen: 'Train', anlernenEnde: 'Finish training',
    anlernHinweis: 'Put this set’s dice into the tray individually or next to each other. Enter the visible values and save them. Repeat for every face and different rotations. On a d4 use the repeated value at the tip or base and check it especially carefully.',
    bekannte: 'Faces known {n}/{max}', fehlen: 'Not trained yet', andereKamera: 'Retrain for this camera. This replaces the previous templates and colour measurements.',
    farbWarnung: 'Similar colours: {a} and {b}. Separate the dice and check their assignment.', satzLeer: 'No dice sets yet. Add a set for each player and die type.',
    wuerfe: 'Roll journal', keineWuerfe: 'No rolls awaiting confirmation.', ungeprueft: 'Please check', vorschlag: 'Matching suggestion', liegtNoch: 'already there', auslassen: 'Exclude',
    unbekannt: 'no dice set', wert: 'Value', sicher: 'Recognition matched', unsicher: 'Uncertain count or assignment. Separate the dice and check every value.',
    uebernehmen: 'Confirm', lernen: 'Save templates', verwerfen: 'Discard roll', gruppe: 'Roll for {spieler}', spielerFehlt: 'Player missing',
    w100: 'Confirm as a d100 pair', w100Hinweis: 'Exactly one tens d10 and one ordinary d10 for the same player. Enter the units die’s printed 0 as 10; 00 + 0 means 100.',
    zehnerWahl: 'Tens die for d100', einerWahl: 'Units die for d100', waehlen: 'Please select', paarBestaetigen: 'Confirm d100 pair', restHinweis: 'Other dice remain available for separate confirmation.',
    ausgelassenHinweis: 'Excluded new dice remain available to check later. “Discard roll” removes the remaining roll.', keinNachlernen: 'Trained for another camera. This confirmation leaves the previous templates unchanged.',
    w10Hinweis: 'd10: enter the printed 0 as 10. Tens die: enter 00 as 0.', bestaetigte: 'Confirmed rolls', bestaetigteLeer: 'No confirmed rolls yet.', verwendet: 'used', verworfen: 'discarded', bereit: 'available at the table', andererSpielabend: 'another game session',
    verwirfVorschlag: 'Discard suggestion', ueberzahl: 'More dice detected than registered for this set.', laufend: 'Dice camera running', offeneWuerfe: 'Check {n} rolls', zurKamera: 'Open dice camera',
    stopHinweis: 'Camera off discards unconfirmed images. Confirmed values are retained.', lernend: 'Training: {name}', gespeichert: 'Saved.', fehler: 'Saving failed: {meldung}',
  },
};
type Labels = (typeof L)['de'];
const MIN_BEREICH = 0.05;

function statusText(s: KameraSnapshot, l: Labels): string {
  return s.status === 'startet' ? l.startet : s.status === 'aus' ? l.aus : s.status === 'ohne' ? l.statusOhne
    : s.status === 'groesse' ? l.groesse : s.status === 'bereit' ? l.statusBereit : s.status === 'bewegung' ? l.statusBewegung
    : s.status === 'hand' ? l.statusHand : s.status === 'leer' ? l.statusLeer : fmt(l.statusWurf, { n: s.anzahl });
}
function meldungText(s: KameraSnapshot, l: Labels): string {
  const key = s.meldung;
  return key === 'kamera-gewechselt' ? l.kameraGewechselt : key === 'aufgenommen' ? l.aufgenommen : key === 'eingemessen' ? l.eingemessen
    : key === 'erst-leer' ? l.erstLeer : key === 'hand-weg' ? l.handWeg : key === 'genau-einer' ? fmt(l.genauEiner, { n: s.anzahl }) : key === 'voll' ? l.voll : '';
}

/** App-wide status; does not own the camera lifecycle. */
export function KameraStatus() {
  const s = useKamera();
  const l = useT(L);
  const { go } = useApp();
  if (!s.stream && s.status !== 'startet' && !s.wuerfe.length) return null;
  return <div className="kamera-global no-print" role="status">
    <strong>{s.status === 'startet' ? l.startet : l.laufend}</strong>
    <button type="button" className="mini-text" onClick={() => go('wuerfelkamera')}>{s.wuerfe.length ? fmt(l.offeneWuerfe, { n: s.wuerfe.length }) : l.zurKamera}</button>
    <button type="button" className="mini-text" onClick={stopKamera}>{l.stoppen}</button>
  </div>;
}

export function WuerfelKameraView() {
  const l = useT(L);
  const {locale} = useApp();
  const [db] = useState(() => store);
  const s = useKamera();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; bis: { x: number; y: number } } | null>(null);
  useEffect(() => { void initialisiereKamera(db).catch(() => undefined); }, [db]);
  useEffect(() => {
    if (!s.video) return;
    const zeichnen = () => {
      const video = s.video, c = canvas.current;
      if (!video?.videoWidth || !c) return;
      const w = 640, h = Math.round(video.videoHeight / video.videoWidth * w);
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, w, h);
      const d = drag.current;
      const b = d ? { x: Math.min(d.x, d.bis.x), y: Math.min(d.y, d.bis.y), b: Math.abs(d.x - d.bis.x), h: Math.abs(d.y - d.bis.y) } : s.e.bereich;
      ctx.fillStyle = 'rgba(0,0,0,.45)';
      ctx.fillRect(0, 0, w, b.y * h); ctx.fillRect(0, (b.y + b.h) * h, w, h);
      ctx.fillRect(0, b.y * h, b.x * w, b.h * h); ctx.fillRect((b.x + b.b) * w, b.y * h, w, b.h * h);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]); ctx.strokeRect(b.x * w, b.y * h, b.b * w, b.h * h); ctx.setLineDash([]);
      if (!d) s.rahmen.forEach((die, index) => {
        const r = die.rahmen, x = r.x * w, y = r.y * h;
        ctx.strokeStyle = die.liegtNoch ? '#ddd' : '#ffd23f'; ctx.lineWidth = 3; ctx.setLineDash(die.liegtNoch ? [5, 4] : []);
        ctx.strokeRect(x - 2, y - 2, r.b * w + 4, r.h * h + 4); ctx.setLineDash([]);
        ctx.fillStyle = die.liegtNoch ? '#ddd' : '#ffd23f'; ctx.fillRect(x - 2, y - 20, 22, 20);
        ctx.fillStyle = '#111'; ctx.font = 'bold 14px sans-serif'; ctx.fillText(String(index + 1), x + 3, y - 5);
      });
    };
    zeichnen();
    const timer = setInterval(zeichnen, 100);
    return () => clearInterval(timer);
  }, [s.video, s.e, s.rahmen]);

  const relativ = (ev: ReactPointerEvent<HTMLCanvasElement>) => {
    const r = ev.currentTarget.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)) };
  };
  const ende = () => {
    const d = drag.current; drag.current = null;
    if (!d) return;
    const bereich: Bereich = { x: Math.min(d.x, d.bis.x), y: Math.min(d.y, d.bis.y), b: Math.abs(d.x - d.bis.x), h: Math.abs(d.y - d.bis.y) };
    if (bereich.b >= MIN_BEREICH && bereich.h >= MIN_BEREICH) kameraEinstellen({ ...s.e, bereich });
  };
  const feld = (key: keyof Bereich, text: string) => {
    if (!text.trim() || !Number.isFinite(Number(text))) return;
    const bereich = { ...s.e.bereich, [key]: Math.min(key === 'x' || key === 'y' ? 95 : 100, Math.max(0, Number(text))) / 100 };
    bereich.b = Math.max(MIN_BEREICH, Math.min(1 - bereich.x, bereich.b));
    bereich.h = Math.max(MIN_BEREICH, Math.min(1 - bereich.y, bereich.h));
    kameraEinstellen({ ...s.e, bereich });
  };
  const aktiv = !!s.stream;
  return <>
    <header className="page-header">
      <div className="page-heading-copy"><h1>{l.titel}</h1></div>
      {aktiv || s.status === 'startet' ? <button type="button" onClick={stopKamera}>{l.stoppen}</button>
        : <button type="button" className="primary" onClick={() => void starteKamera()}>{l.starten}</button>}
    </header>
    <p className="muted">{l.einleitung} {l.datenschutz}</p>
    {s.fehler && <p className="warn" role="alert">{l.kameraFehler} <small>{s.fehler}</small></p>}
    <div className="kamera-raster">
      <div className="kamera-bild">
        {aktiv ? <canvas ref={canvas} className="kamera-vorschau" role="img" aria-label={fmt(l.vorschauStatus, { status: statusText(s, l) })}
          onPointerDown={(ev) => { const p = relativ(ev); ev.currentTarget.setPointerCapture(ev.pointerId); drag.current = { ...p, bis: p }; }}
          onPointerMove={(ev) => { if (drag.current) drag.current.bis = relativ(ev); }} onPointerUp={ende} onPointerCancel={() => { drag.current = null; }} />
          : <div className="kamera-aus muted"><p>{statusText(s, l)}</p><p>{l.kameraHinweis}</p></div>}
        {aktiv && <p className="kamera-status" role="status">{statusText(s, l)}</p>}
        {s.licht && <p className="warn-text">{s.licht === 'dunkel' ? l.dunkel : l.hell}</p>}
        <p className="muted kamera-klein">{l.stopHinweis}</p>
      </div>
      <section className="panel kamera-schritte" aria-label={l.schritte}>
        <h2>{l.schritte}</h2>
        <ol>
          <li><strong>1. {l.s1}</strong><span className="muted">{aktiv ? l.erledigt : s.status === 'startet' ? l.startet : l.offen}</span>{s.geraete.length > 0 && <label className="field">{l.kamera}<select value={s.e.geraetId ?? ''} onChange={(ev) => void starteKamera(ev.target.value || null)}>
            {s.geraete.map((g, index) => <option key={g.deviceId || index} value={g.deviceId}>{g.label || `${l.kamera} ${index + 1}`}</option>)}
          </select></label>}</li>
          <li><strong>2. {l.s2}</strong><span className="muted">{l.s2text}</span><button type="button" onClick={() => kameraEinstellen({ ...s.e, bereich: { x: 0, y: 0, b: 1, h: 1 } })}>{l.ganz}</button>
            <details><summary>{l.bereichGenau}</summary><div className="row">{([['x', l.links], ['y', l.oben], ['b', l.breite], ['h', l.hoehe]] as const).map(([key, name]) =>
              <label className="field kamera-kurz" key={key}>{name}<input type="number" min={0} max={100} value={Math.round(s.e.bereich[key] * 100)} onChange={(ev) => feld(key, ev.target.value)} /></label>)}</div></details>
          </li>
          <li><strong>3. {l.s3}</strong><span className="muted">{s.sammelt ? l.nimmtAuf : s.hintergrund ? l.erledigt : l.offen}</span><span className="muted">{l.s3text}</span><button type="button" disabled={!aktiv || s.sammelt} onClick={leereSchaleAufnehmen}>{s.sammelt ? l.nimmtAuf : s.hintergrund ? l.neuAufnehmen : l.aufnehmen}</button></li>
          <li><strong>4. {l.s4}</strong><span className="muted">{s.e.wuerfelFlaeche ? l.erledigt : l.offen}</span><span className="muted">{l.s4text}</span><button type="button" disabled={!aktiv || !s.hintergrund} onClick={wuerfelEinmessen}>{l.einmessen}</button></li>
        </ol>
        <label className="field">{l.empfindlichkeit}<input type="range" min={15} max={60} value={75 - s.e.farbSchwelle} onChange={(ev) => kameraEinstellen({ ...s.e, farbSchwelle: 75 - Number(ev.target.value) })} /></label>
        <span className="muted kamera-klein">{l.empfHinweis}</span>
        {s.meldung && <p role="status" className={s.meldung === 'aufgenommen' || s.meldung === 'eingemessen' ? 'ok' : 'warn-text'}>{meldungText(s, l)}</p>}
      </section>
    </div>
    <section className="panel">
      <label className="row"><input type="checkbox" checked={!s.e.modellAus} onChange={(ev) => kameraEinstellen({...s.e, modellAus: !ev.target.checked})} />{l.modell}</label>
      {!s.e.modellAus && <p className="muted kamera-klein" role="status">{{wartet: l.modellWartet, laedt: l.modellLaedt, liest: l.modellLiest, bereit: l.modellBereit, 'nicht-verfuegbar': l.modellFehler}[s.modellStatus]}</p>}
      {!s.e.modellAus && s.modellStatus === 'nicht-verfuegbar' && <><small>{s.modellFehler}</small><button type="button" onClick={modellNeuVersuchen}>{l.modellRetry}</button></>}
      <p className="muted kamera-klein"><a href="https://huggingface.co/G-G-Games/diecamera-models" target="_blank" rel="noreferrer">dieCamera · AGPL-3.0</a> · <a href="https://github.com/Galaktron234/Wuerfelchronist" target="_blank" rel="noreferrer">{locale === 'de' ? 'Quellcode' : 'Source code'}</a></p>
    </section>
    <GlobaleMusterStatus />
    <WuerfelSaetze />
    <KameraWurfProtokoll />
  </>;
}

function useHelden() {
  const [db] = useState(() => store);
  const { abenteuerSystem } = useApp();
  return useLive(async () => (await db.docs.where('type').equals('held').toArray()).filter((d) => !d.deleted && d.system === abenteuerSystem)
    .map((d) => ({ id: d.id, name: String((d.data.held as { name?: string } | undefined)?.name ?? d.data.name ?? d.id) })), [db.name, abenteuerSystem], [] as { id: string; name: string }[]);
}

function WuerfelSaetze() {
  const s = useKamera(), l = useT(L), { locale } = useApp(), helden = useHelden();
  const [edit, setEdit] = useState<WuerfelSatz | null>(null);
  const [spieler, setSpieler] = useState(''), [heldId, setHeldId] = useState(''), [art, setArt] = useState<WuerfelArt>('w20');
  const [anzahl, setAnzahl] = useState('3'), [name, setName] = useState(''), [fehler, setFehler] = useState(''), [busy, setBusy] = useState(false);
  const reset = () => { setEdit(null); setSpieler(''); setHeldId(''); setArt('w20'); setAnzahl('3'); setName(''); };
  const speichern = async () => {
    setBusy(true); setFehler('');
    try {
      const fields = { spieler, heldId: heldId || null, art, anzahl: Number(anzahl), bezeichnung: name };
      await speichereWuerfelSatz(edit ? { ...edit, ...fields } : neuerSatz({ ...fields, kameraId: s.e.geraetId }));
      reset();
    } catch (error) { setFehler(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  };
  const saetze = s.saetze.filter((satz) => !satz.heldId || helden.some((h) => h.id === satz.heldId));
  const current = saetze.find((satz) => satz.id === s.anlernenSatzId);
  const paare = aehnlichePaare(saetze.filter((satz) => satz.kameraId === s.e.geraetId));
  return <section className="panel kamera-saetze">
    <h2>{l.saetze}</h2>
    <form className="row" aria-label={edit ? l.satzAendern : l.satzNeu} onSubmit={(ev) => { ev.preventDefault(); void speichern(); }}>
      <label className="field">{l.spieler}<input required maxLength={120} list="kamera-heldnamen" value={spieler} onChange={(ev) => setSpieler(ev.target.value)} /></label>
      <datalist id="kamera-heldnamen">{helden.map((held) => <option key={held.id} value={held.name} />)}</datalist>
      <label className="field">{l.held}<select value={heldId} onChange={(ev) => { setHeldId(ev.target.value); if (!spieler.trim()) setSpieler(helden.find((held) => held.id === ev.target.value)?.name ?? ''); }}>
        <option value="">{l.ohneHeld}</option>{helden.map((held) => <option key={held.id} value={held.id}>{held.name}</option>)}
      </select></label>
      <label className="field">{l.art}<select value={art} onChange={(ev) => setArt(ev.target.value as WuerfelArt)}>{WUERFEL_ARTEN.map((a) => <option key={a} value={a}>{artLabel(a, locale)}</option>)}</select></label>
      <label className="field kamera-kurz">{l.anzahl}<input type="number" required min={1} max={30} value={anzahl} onChange={(ev) => setAnzahl(ev.target.value)} /></label>
      <label className="field">{l.bezeichnung}<input maxLength={80} value={name} onChange={(ev) => setName(ev.target.value)} /></label>
      <button type="submit" className="primary" disabled={busy || !spieler.trim()}>{edit ? l.satzAendern : l.satzNeu}</button>
      {edit && <button type="button" onClick={reset}>{l.abbrechen}</button>}
    </form>
    {fehler && <p className="warn-text" role="alert">{fehler}</p>}
    {paare.map(([a, b]) => <p className="warn-text" key={`${a.id}:${b.id}`}>{fmt(l.farbWarnung, { a: `${a.spieler} ${a.bezeichnung}`, b: `${b.spieler} ${b.bezeichnung}` })}</p>)}
    {!saetze.length && <p className="muted">{l.satzLeer}</p>}
    <ul className="kamera-satzliste">{saetze.map((satz) => {
      const known = bekannteWerte(satz.muster, satz.art), passt = satz.kameraId === s.e.geraetId;
      return <li key={satz.id}>
        <div className="row"><span className="farbpunkt" style={{ background: satz.farbe ? labZuCss(satz.farbe) : 'transparent' }} aria-hidden="true" />
          <strong className="grow">{satz.spieler} · {satz.anzahl} × {artLabel(satz.art, locale)}{satz.bezeichnung ? ` · ${satz.bezeichnung}` : ''}</strong>
          <button type="button" aria-pressed={s.anlernenSatzId === satz.id} disabled={!s.stream || !s.hintergrund} onClick={() => anlernSatzWaehlen(s.anlernenSatzId === satz.id ? null : satz.id)}>{s.anlernenSatzId === satz.id ? l.anlernenEnde : l.anlernen}</button>
          <button type="button" onClick={() => { setEdit(satz); setSpieler(satz.spieler); setHeldId(satz.heldId ?? ''); setArt(satz.art); setAnzahl(String(satz.anzahl)); setName(satz.bezeichnung); }}>{l.bearbeiten}</button>
          <ConfirmButton label={l.entfernen} confirm={l.wirklich} onConfirm={() => void loescheWuerfelSatz(satz.id).catch((error: unknown) => setFehler(String(error)))} />
        </div>
        <p className="kamera-klein">{fmt(l.bekannte, { n: known.size, max: gueltigeSeiten(satz.art).length })}{!passt && <span className="warn-text"> · {l.andereKamera}</span>}</p>
        <div className="kamera-seiten" aria-label={fmt(l.bekannte, { n: known.size, max: gueltigeSeiten(satz.art).length })}>{gueltigeSeiten(satz.art).map((value) => <span className={known.has(value) && passt ? 'ok' : 'muted'} key={value} title={known.has(value) && passt ? l.erledigt : l.fehlen}>{satz.art === 'w10z' ? String(value).padStart(2, '0') : value}</span>)}</div>
      </li>;
    })}</ul>
    {current && <div className="hint-box"><strong>{fmt(l.lernend, { name: `${current.spieler} ${current.bezeichnung}` })}</strong><p>{l.anlernHinweis}</p><button type="button" onClick={() => anlernSatzWaehlen(null)}>{l.anlernenEnde}</button></div>}
  </section>;
}

/** May also be shown at the table without mounting a second camera or video loop. */
export function KameraWurfProtokoll({ sitzungId }: { sitzungId?: string | null } = {}) {
  const s = useKamera(), l = useT(L), { locale, abenteuerId } = useApp(), helden = useHelden();
  const [db] = useState(() => store);
  const history = useLive(() => leseBestaetigteWuerfe(db), [db.name], []);
  const [fehler, setFehler] = useState('');
  const sitzungen = useDocs<Sitzung>('sitzung', abenteuerId ?? '__kein_abenteuer__');
  const aktiveSitzung = useAktiveSitzung(abenteuerId ?? null);
  const ids = new Set(sitzungen.map((d) => d.id));
  // Ältere Würfe aus V1.0.0 hatten nur die Spielabend-ID. Historie früherer
  // Spielabende bleibt in der Kamera sichtbar, nicht aber als Vorschlag am Tisch.
  const imKontext = (w: { abenteuerId?: string; sitzungId: string | null }) =>
    (sitzungId === undefined || !w.sitzungId || w.sitzungId === sitzungId) &&
    (!abenteuerId || (w.abenteuerId ? w.abenteuerId === abenteuerId : !w.sitzungId || ids.has(w.sitzungId) || w.sitzungId === sitzungId));
  const offene = s.wuerfe.filter(imKontext);
  const passende = history.filter(imKontext);
  const verfuegbare = passende.filter((w) => !w.verwendet);
  const historie = [...verfuegbare, ...passende.filter((w) => w.verwendet).slice(0, 30)];
  return <section className="panel kamera-protokoll" aria-label={l.wuerfe}>
    <h2>{l.wuerfe}</h2>
    {!offene.length && <p className="muted">{l.keineWuerfe}</p>}
    <div className="kamera-wuerfe">{offene.map((wurf) => <WurfPruefen key={wurf.id} wurf={wurf} helden={helden} />)}</div>
    <details><summary>{l.bestaetigte} ({verfuegbare.length})</summary>
      {!passende.length && <p className="muted">{l.bestaetigteLeer}</p>}
      <ol className="kamera-history">{historie.map((w) => <li key={w.id} className="row">
        <span className="grow"><strong>{w.spieler}</strong> · {wurfText(w.wuerfel, locale)} <small> · {w.verwendet ? w.verwendung === 'verworfen' ? l.verworfen : `${l.verwendet}: ${w.verwendung}` : w.sitzungId && w.sitzungId !== (sitzungId === undefined ? aktiveSitzung?.id : sitzungId) ? l.andererSpielabend : l.bereit}</small></span>
        {!w.verwendet && <button type="button" onClick={() => void verwerfeWurf(db, w.id).catch((error: unknown) => setFehler(String(error)))}>{l.verwirfVorschlag}</button>}
      </li>)}</ol>
    </details>
    {fehler && <p role="alert" className="warn-text">{fehler}</p>}
  </section>;
}

function WurfPruefen({ wurf, helden }: { wurf: KameraWurf; helden: { id: string; name: string }[] }) {
  const s = useKamera(), l = useT(L), { locale } = useApp();
  const [busy, setBusy] = useState(false), [fehler, setFehler] = useState('');
  const [prozent, setProzent] = useState<Record<string, boolean>>({});
  const [paarWahl, setPaarWahl] = useState<Record<string, { zehner?: string; einer?: string }>>({});
  const gruppen = new Map<string, KameraWuerfel[]>();
  for (const w of wurf.wuerfel) if (!w.erledigt && !w.auslassen) {
    const key = JSON.stringify([w.spieler.trim(), w.heldId]);
    gruppen.set(key, [...(gruppen.get(key) ?? []), w]);
  }
  const speichern = async (dice: KameraWuerfel[], alsProzent = false) => {
    setBusy(true); setFehler('');
    try { await uebernehmeKameraGruppe(wurf.id, dice.map((w) => w.id), alsProzent, locale); }
    catch (error) { setFehler(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  };
  const saetze = s.saetze.filter((satz) => !satz.heldId || helden.some((h) => h.id === satz.heldId));
  const training = saetze.find((satz) => satz.id === wurf.anlernenSatzId);
  return <article className="kamera-wurf" aria-label={`${l.wuerfe} ${new Date(wurf.zeit).toLocaleTimeString(locale === 'de' ? 'de-DE' : 'en-GB')}`}>
    <div className="row"><strong className="grow">{training ? fmt(l.lernend, { name: `${training.spieler} ${training.bezeichnung}` }) : new Date(wurf.zeit).toLocaleTimeString(locale === 'de' ? 'de-DE' : 'en-GB')}</strong>
      <button type="button" disabled={busy} onClick={() => verwerfeKameraWurf(wurf.id)}>{l.verwerfen}</button></div>
    {wurf.unsicher && <p className="warn-text">{l.unsicher}</p>}
    <div className="kamera-wuerfelraster">{wurf.wuerfel.map((w, index) => {
      const set = (change: Parameters<typeof korrigiereKameraWuerfel>[2]) => korrigiereKameraWuerfel(wurf.id, w.id, change);
      const label = `${index + 1}`;
      return <fieldset key={w.id} disabled={busy || w.erledigt} className={`kamera-wuerfelkarte${w.auslassen ? ' kamera-ausgelassen' : ''}`}>
        <legend>{index + 1}. {w.erledigt ? l.erledigt : w.gefunden.liegtNoch ? l.liegtNoch : w.sicher ? l.vorschlag : l.ungeprueft}</legend>
        <div className="row"><img src={w.bild || undefined} alt={`${l.wert} ${index + 1}`} width={72} height={72} /><span className="farbpunkt" style={{ background: `rgb(${w.gefunden.farbe.r},${w.gefunden.farbe.g},${w.gefunden.farbe.b})` }} aria-hidden="true" />
          <label className="row"><input type="checkbox" checked={w.auslassen} onChange={(ev) => set({ auslassen: ev.target.checked })} />{l.auslassen}</label>
        </div>
        <label className="field">{l.saetze}<select aria-label={`${l.saetze} ${label}`} disabled={!!wurf.anlernenSatzId} value={w.satzId ?? ''} onChange={(ev) => set({ satzId: ev.target.value || null })}>
          <option value="">{l.unbekannt}</option>{saetze.map((satz) => <option key={satz.id} value={satz.id}>{satz.spieler} · {artLabel(satz.art, locale)} {satz.bezeichnung}</option>)}
        </select></label>
        {!wurf.anlernenSatzId && w.satzId && s.saetze.some((satz) => satz.id === w.satzId && satz.kameraId !== wurf.kameraId) && <small className="warn-text">{l.keinNachlernen}</small>}
        <div className="row"><label className="field grow">{l.spieler}<input aria-label={`${l.spieler} ${label}`} disabled={!!wurf.anlernenSatzId} maxLength={120} value={w.spieler} onChange={(ev) => set({ spieler: ev.target.value })} /></label>
          <label className="field grow">{l.held}<select aria-label={`${l.held} ${label}`} disabled={!!wurf.anlernenSatzId} value={w.heldId ?? ''} onChange={(ev) => set({ heldId: ev.target.value || null })}><option value="">{l.ohneHeld}</option>{helden.map((held) => <option key={held.id} value={held.id}>{held.name}</option>)}</select></label>
        </div>
        <div className="row"><label className="field grow">{l.art}<select aria-label={`${l.art} ${label}`} disabled={!!wurf.anlernenSatzId} value={w.art} onChange={(ev) => set({ art: ev.target.value as WuerfelArt })}>{WUERFEL_ARTEN.map((a) => <option key={a} value={a}>{artLabel(a, locale)}</option>)}</select></label>
          <label className="field kamera-kurz">{l.wert}<input type="number" aria-label={`${l.wert} ${label}`} min={w.art === 'w10z' ? 0 : 1} max={w.art === 'w10z' ? 90 : Math.max(...gueltigeSeiten(w.art))} step={w.art === 'w10z' ? 10 : 1} value={w.wert ?? ''} aria-invalid={w.wert !== null && !gueltigerWert(w.art, w.wert)} onChange={(ev) => set({ wert: ev.target.value.trim() ? Number(ev.target.value) : null })} /></label>
        </div>
        {w.quelle === 'modell' && <small className="muted">{l.modellVorschlag}</small>}
        <MusterAktionen key={`${w.art}:${w.wert}`} wurf={wurf} w={w} />
      </fieldset>;
    })}</div>
    {wurf.wuerfel.some((w) => !w.erledigt && w.auslassen && !w.gefunden.liegtNoch) && <p className="muted kamera-klein">{l.ausgelassenHinweis}</p>}
    {wurf.wuerfel.some((w) => w.art === 'w10' || w.art === 'w10z') && <p className="muted kamera-klein">{l.w10Hinweis}</p>}
    {[...gruppen].map(([key, dice]) => {
      const zehner = dice.filter((w) => w.art === 'w10z'), einer = dice.filter((w) => w.art === 'w10');
      const zehnerId = paarWahl[key]?.zehner ?? (zehner.length === 1 ? zehner[0]!.id : '');
      const einerId = paarWahl[key]?.einer ?? (einer.length === 1 ? einer[0]!.id : '');
      const paar = [...zehner.filter((w) => w.id === zehnerId), ...einer.filter((w) => w.id === einerId)];
      const alsProzent = !wurf.anlernenSatzId && zehner.length > 0 && !!prozent[key];
      const auswahl = alsProzent ? paar : dice;
      const gueltig = auswahl.length > 0 && auswahl.every((w) => !!w.spieler.trim() && w.wert !== null && gueltigerWert(w.art, w.wert));
      const valid = gueltig && (!!wurf.anlernenSatzId || (alsProzent ? paar.length === 2 : !zehner.length));
      const zaehler = s.saetze.some((satz) => dice.filter((w) => w.satzId === satz.id).length > satz.anzahl);
      const result = alsProzent && paar.length === 2 && gueltig ? w100Wert(paar[0]!.wert!, paar[1]!.wert!) : null;
      return <div className="kamera-bestaetigen" key={key}>
        <strong>{fmt(l.gruppe, { spieler: dice[0]!.spieler || l.spielerFehlt })}: {dice.map((w) => `${artLabel(w.art, locale)} ${w.wert ?? '?'}`).join(' · ')}</strong>
        {zaehler && <span className="warn-text">{l.ueberzahl}</span>}
        {!wurf.anlernenSatzId && zehner.length > 0 && <><label className="row"><input type="checkbox" checked={!!prozent[key]} disabled={busy || (!einer.length && !prozent[key])} onChange={(ev) => setProzent({ ...prozent, [key]: ev.target.checked })} />{l.w100}{result !== null && <strong> → {result}</strong>}</label>
          {alsProzent && <div className="row">{([['zehner', l.zehnerWahl, zehner, zehnerId], ['einer', l.einerWahl, einer, einerId]] as const).map(([teil, name, moegliche, id]) => <label className="field" key={teil}>{name}
            <select aria-label={`${name} · ${dice[0]!.spieler}`} value={id} disabled={busy} onChange={(ev) => setPaarWahl({ ...paarWahl, [key]: { ...paarWahl[key], [teil]: ev.target.value } })}>
              <option value="">{l.waehlen}</option>{moegliche.map((w) => <option key={w.id} value={w.id}>{wurf.wuerfel.findIndex((x) => x.id === w.id) + 1}. {artLabel(w.art, locale)} · {w.wert ?? '?'}</option>)}
            </select></label>)}</div>}
          <small className="muted">{l.w100Hinweis} {dice.length > 2 && l.restHinweis}</small></>}
        <button type="button" className="primary" disabled={busy || !valid} onClick={() => void speichern(auswahl, alsProzent)}>{wurf.anlernenSatzId ? l.lernen : alsProzent ? l.paarBestaetigen : l.uebernehmen} · {dice[0]!.spieler || l.spielerFehlt}</button>
      </div>;
    })}
    {fehler && <p className="warn-text" role="alert">{fehler}</p>}
  </article>;
}
