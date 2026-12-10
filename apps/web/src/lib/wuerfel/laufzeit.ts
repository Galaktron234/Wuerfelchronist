import { liveQuery } from 'dexie';
import { useSyncExternalStore } from 'react';
import type { LocalStore } from '../store';
import { inPixel, mitteln, type Bereich, type Bild } from './bild';
import { DiceReaderClient, type ModellStatus } from './diecamera-client';
import { modellZuordnen, schalenBild, type ModellLesung } from './diecamera-inferenz';
import { auswerten, lichtPruefen, WurfErkenner, type Auswertung, type GefundenerWuerfel, type Lichthinweis } from './erkennung';
import { bildAusVideo, einstellungenLaden, einstellungenSpeichern, hintergrundLaden, hintergrundSpeichern, kameraWechsel, type KameraEinstellungen } from './kamera';
import { drehungen, lesen, musterAus, globalesMerkmal, type WuerfelArt } from './lesen';
import { GLOBAL_MUSTER_FORMAT } from '@wuerfelchronist/shared';
import { globalLesen, ladeGlobaleMuster, teileGlobalesMuster } from './global';
import { messungUebernehmen, zuordnen, type WuerfelSatz } from './saetze';
import { gueltigerWert, w100Wert, type WurfWert } from './werte';
import { bestaetigeWurf } from './wuerfe';

export type KameraZustand = 'aus' | 'startet' | 'ohne' | 'bereit' | 'bewegung' | 'hand' | 'leer' | 'wurf' | 'groesse';
export type KameraMeldung = 'kamera-gewechselt' | 'aufgenommen' | 'eingemessen' | 'erst-leer' | 'hand-weg' | 'genau-einer' | 'voll' | null;

export interface KameraWuerfel {
  id: string;
  gefunden: GefundenerWuerfel;
  bild: string;
  satzId: string | null;
  spieler: string;
  heldId: string | null;
  art: WuerfelArt;
  wert: number | null;
  sicher: boolean;
  guete: number;
  quelle?: 'global' | 'lokal' | 'modell';
  auslassen: boolean;
  erledigt: boolean;
}

export interface KameraWurf {
  id: string;
  zeit: string;
  sitzungId: string | null;
  abenteuerId?: string;
  kameraId: string | null;
  anlernenSatzId: string | null;
  unsicher: boolean;
  /** Nur flüchtig für Lesen/Nachlernen; wird nie gespeichert oder übertragen. */
  original: Bild;
  wuerfel: KameraWuerfel[];
}

export interface KameraSnapshot {
  konto: string | null;
  e: KameraEinstellungen;
  stream: MediaStream | null;
  video: HTMLVideoElement | null;
  geraete: MediaDeviceInfo[];
  status: KameraZustand;
  hintergrund: Bild | null;
  licht: Lichthinweis;
  rahmen: GefundenerWuerfel[];
  saetze: WuerfelSatz[];
  wuerfe: KameraWurf[];
  anlernenSatzId: string | null;
  sammelt: boolean;
  meldung: KameraMeldung;
  anzahl: number;
  fehler: string | null;
  modellStatus: ModellStatus;
  modellFehler: string | null;
}

const leer = (): KameraSnapshot => ({ konto: null, e: einstellungenLaden(), stream: null, video: null, geraete: [], status: 'aus', hintergrund: null, licht: null, rahmen: [], saetze: [], wuerfe: [], anlernenSatzId: null, sammelt: false, meldung: null, anzahl: 0, fehler: null, modellStatus: 'wartet', modellFehler: null });
let state = leer();
let db: LocalStore | null = null;
let init: Promise<void> = Promise.resolve();
let generation = 0;
let anfrage = 0;
let sitzungId: string | null = null;
let abenteuerId: string | undefined;
let passendeHelden: ReadonlySet<string> | null = null;
let sub: { unsubscribe(): void } | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let globaleAktualisierungBeenden: (() => void) | null = null;
let erkennen: WurfErkenner | null = null;
let letztesBild: Bild | null = null;
let sammlung: Bild[] | null = null;
const listeners = new Set<() => void>();
const inArbeit = new Set<string>();
const bestaetigungsIds = new Map<string, string>();
const MAX_WUERFE = 8;
let modellClient: DiceReaderClient | null = null;
let modellEpoch = 0;
let modellQueue: {wurf: KameraWurf; bereich: Bereich}[] = [];
let modellLaufend = false;

function stopModell() {
  modellEpoch++;
  modellClient?.close(); modellClient = null;
  modellQueue = []; modellLaufend = false;
  publish({ modellStatus: 'wartet', modellFehler: null });
}
export function modellNeuVersuchen() { stopModell(); }

/** Only unedited rows of the exact captured roll can receive asynchronous suggestions. */
function modellUebernehmen(wurf: KameraWurf, lesungen: ModellLesung[]) {
  if (inArbeit.has(wurf.id) || wurf.abenteuerId !== abenteuerId || wurf.sitzungId !== sitzungId || wurf.kameraId !== state.e.geraetId) return;
  const aktuell = state.wuerfe.find((w) => w.id === wurf.id);
  if (!aktuell) return;
  const zuordnung = modellZuordnen(wurf.wuerfel.map((w) => w.gefunden.rahmen), lesungen);
  let changed = false;
  const wuerfel = aktuell.wuerfel.map((w) => {
    const index = wurf.wuerfel.indexOf(w); // identity changes on every manual edit or confirmation
    const m = zuordnung.get(index);
    if (!m || w.erledigt || w.auslassen || w.sicher) return w;
    if (w.satzId && w.art !== m.art) return w; // never change a private set/type assignment
    const wert = m.wert !== null && gueltigerWert(m.art, m.wert) ? m.wert : null;
    const global = wert === null && (!w.satzId || w.wert === null) ? globalLesen(wurf.original, w.gefunden, m.art) : null;
    if (wert === null && !global && w.art === m.art && w.wert !== null) return w;
    changed = true;
    return { ...w, art: m.art, wert: wert ?? global?.wert ?? null, guete: global?.guete ?? m.guete, sicher: false, quelle: global ? 'global' as const : 'modell' as const };
  });
  if (changed) publish({wuerfe: state.wuerfe.map((w) => w.id === aktuell.id ? {...aktuell, wuerfel} : w)});
}

/** Reuse one model worker per active camera. Queue existing roll references, not extra image copies. */
async function modellWarteschlange() {
  if (modellLaufend || state.e.modellAus || state.modellStatus === 'nicht-verfuegbar') return;
  const epoch = modellEpoch;
  modellLaufend = true;
  try {
    while (modellQueue.length && epoch === modellEpoch && state.stream) {
      const {wurf, bereich} = modellQueue.shift()!;
      if (!state.wuerfe.some((w) => w.id === wurf.id) || wurf.abenteuerId !== abenteuerId || wurf.sitzungId !== sitzungId) continue;
      modellClient ??= new DiceReaderClient(() => new Worker(new URL('./diecamera.worker.ts', import.meta.url), {type: 'module'}), (modellStatus, fehler) => {
        if (epoch === modellEpoch) publish({modellStatus, modellFehler: fehler ?? null});
      });
      const original = wurf.original;
      const p = inPixel(bereich, original.breite, original.hoehe);
      const roi = {x: p.x0 / original.breite, y: p.y0 / original.hoehe, b: (p.x1 - p.x0) / original.breite, h: (p.y1 - p.y0) / original.hoehe};
      const lesungen = await modellClient.lesen(schalenBild(original, bereich));
      if (epoch !== modellEpoch || !state.stream) return;
      if (!lesungen) { modellQueue = []; break; }
      modellUebernehmen(wurf, lesungen.map((m) => ({...m, rahmen: { x: roi.x + m.rahmen.x * roi.b, y: roi.y + m.rahmen.y * roi.h, b: m.rahmen.b * roi.b, h: m.rahmen.h * roi.h }})));
    }
  } catch (error) {
    if (epoch === modellEpoch) { stopModell(); publish({modellStatus: 'nicht-verfuegbar', modellFehler: String(error)}); }
  } finally { if (epoch === modellEpoch) modellLaufend = false; }
}

function publish(next: Partial<KameraSnapshot>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}
export const getKameraSnapshot = () => state;
export const subscribeKamera = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useKamera = () => useSyncExternalStore(subscribeKamera, getKameraSnapshot, getKameraSnapshot);
export const kameraKontext = (id: string | null, heldenIds?: readonly string[], abenteuer?: string) => {
  const kontextGewechselt = sitzungId !== id || abenteuerId !== abenteuer;
  sitzungId = id;
  abenteuerId = abenteuer;
  const next = heldenIds === undefined ? null : new Set(heldenIds);
  const gleich = next === null ? passendeHelden === null : passendeHelden !== null && next.size === passendeHelden.size && [...next].every((held) => passendeHelden!.has(held));
  if (kontextGewechselt || !gleich) stopModell();
  if (!gleich) {
    passendeHelden = next;
    if (state.anlernenSatzId && !kontextSaetze().some((satz) => satz.id === state.anlernenSatzId)) publish({ anlernenSatzId: null });
    aktuellerErkenner();
  }
};

// Kalibrierung bleibt wiederverwendbar. Nur Sätze ohne Heldenbindung oder mit
// einem Helden des aktiven Regelsystems nehmen an der Erkennung teil.
function kontextSaetze() {
  return state.saetze.filter((satz) => !satz.heldId || passendeHelden === null || passendeHelden.has(satz.heldId));
}

function aktuellerErkenner(neu = false) {
  const flaechen = kontextSaetze().filter((s) => s.kameraId === state.e.geraetId && s.flaeche).map((s) => s.flaeche!);
  const e = { ...state.e, wuerfelFlaechen: flaechen };
  if (!state.hintergrund) erkennen = null;
  else if (erkennen && !neu) erkennen.einstellen(e);
  else erkennen = new WurfErkenner(state.hintergrund, e);
}

/** Wird einmal pro Konto aufgerufen. Navigation lässt diesen Dienst unangetastet. */
export function initialisiereKamera(target: LocalStore): Promise<void> {
  if (db === target) return init;
  stopKamera();
  const gen = ++generation;
  sub?.unsubscribe();
  db = target;
  passendeHelden = null;
  sitzungId = null;
  abenteuerId = undefined;
  state = { ...leer(), konto: target.name, e: einstellungenLaden(target.name) };
  publish({});
  sub = liveQuery(() => target.wuerfelsaetze.toArray()).subscribe({
    next: (saetze) => { if (generation === gen) { publish({ saetze }); aktuellerErkenner(); } },
    error: (error) => { if (generation === gen) publish({ fehler: String(error) }); },
  });
  init = hintergrundLaden(target).then((hintergrund) => {
    if (generation !== gen) return;
    publish({ hintergrund });
    aktuellerErkenner(true);
  }).catch((error: unknown) => {
    if (generation === gen) publish({ fehler: error instanceof Error ? error.message : String(error) });
    throw error;
  });
  return init;
}

/** Beendet auch eine ausstehende Berechtigungsanfrage, sobald sie verspätet antwortet. */
export function stopKamera(): void {
  anfrage++;
  stopModell();
  globaleAktualisierungBeenden?.(); globaleAktualisierungBeenden = null;
  if (timer) clearInterval(timer);
  timer = null;
  const stream = state.stream;
  state.video?.pause();
  if (state.video) state.video.srcObject = null;
  stream?.getTracks().forEach((track) => track.stop());
  sammlung = null;
  letztesBild = null;
  erkennen = null;
  inArbeit.clear();
  bestaetigungsIds.clear();
  publish({ stream: null, video: null, status: 'aus', wuerfe: [], rahmen: [], anlernenSatzId: null, sammelt: false, licht: null });
}

export async function starteKamera(geraetId: string | null = state.e.geraetId): Promise<void> {
  const target = db;
  if (!target) throw new Error('Kamera ist noch nicht bereit.');
  stopKamera();
  const request = ++anfrage;
  const gen = generation;
  publish({ status: 'startet', fehler: null, meldung: null });
  const groesse = { width: { ideal: 1920 }, height: { ideal: 1080 } };
  let stream: MediaStream | null = null;
  try {
    await init;
    if (request !== anfrage || gen !== generation || target !== db) return;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: geraetId ? { ...groesse, deviceId: { exact: geraetId } } : groesse }); }
    catch (error) {
      if (!geraetId || request !== anfrage || gen !== generation) throw error;
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: groesse });
    }
    if (request !== anfrage || gen !== generation) { stream.getTracks().forEach((t) => t.stop()); return; }
    const geraete = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    if (request !== anfrage || gen !== generation) { stream.getTracks().forEach((t) => t.stop()); return; }
    const kameraId = stream.getVideoTracks()[0]?.getSettings().deviceId || geraetId || geraete[0]?.deviceId || 'standard';
    if (kameraId !== state.e.geraetId) {
      const e = kameraWechsel(state.e, kameraId);
      // Bei einem Speicherfehler muss die alte Geräte-ID zum alten Hintergrund passen.
      await hintergrundSpeichern(null, target);
      if (request !== anfrage || gen !== generation) { stream.getTracks().forEach((t) => t.stop()); return; }
      einstellungenSpeichern(e, target.name);
      publish({ e, hintergrund: null, meldung: 'kamera-gewechselt' });
    }
    if (request !== anfrage || gen !== generation) { stream.getTracks().forEach((t) => t.stop()); return; }
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    publish({ stream, video, geraete });
    await video.play();
    if (request !== anfrage || gen !== generation) { video.pause(); stream.getTracks().forEach((t) => t.stop()); return; }
    publish({ status: state.hintergrund ? 'bereit' : 'ohne' });
    if (target.accountId) {
      const konto = target.accountId;
      const refresh = () => { if (!target.syncSignal.aborted && navigator.onLine) void ladeGlobaleMuster(konto, target.syncSignal); };
      // Load the cache even when starting offline. Subsequent refreshes are bounded.
      void ladeGlobaleMuster(konto, target.syncSignal);
      window.addEventListener('online', refresh);
      const interval = setInterval(refresh, 5 * 60_000);
      globaleAktualisierungBeenden = () => { window.removeEventListener('online', refresh); clearInterval(interval); };
    }
    aktuellerErkenner();
    const klein = document.createElement('canvas');
    const gross = document.createElement('canvas');
    let lichtZeit = 0;
    stream.getVideoTracks()[0]?.addEventListener?.('ended', () => { if (request === anfrage) stopKamera(); }, { once: true });
    timer = setInterval(() => {
      if (request !== anfrage || gen !== generation) return;
      try {
        const bild = bildAusVideo(video, klein);
        if (!bild) return;
        letztesBild = bild;
        const jetzt = performance.now();
        if (sammlung) {
          sammlung.push(bild);
          if (sammlung.length >= 10) {
            const hintergrund = mitteln(sammlung);
            sammlung = null;
            publish({ hintergrund, sammelt: false, status: 'bereit', meldung: 'aufgenommen' });
            aktuellerErkenner(true);
            void hintergrundSpeichern(hintergrund, target).catch((error: unknown) => { if (gen === generation) publish({ fehler: String(error) }); });
          }
        } else if (erkennen) {
          const hg = erkennen.aktuellerHintergrund;
          if (hg.breite !== bild.breite || hg.hoehe !== bild.hoehe) publish({ status: 'groesse' });
          else {
            const event = erkennen.bild(bild, jetzt);
            if (event?.typ === 'wurf') {
              const original = bildAusVideo(video, gross, video.videoWidth);
              if (original) empfangeKameraWurf(event.auswertung, original);
            } else if (event) publish({ status: event.typ, ...(event.typ === 'hand' ? {} : { rahmen: [] }) });
          }
        }
        if (jetzt - lichtZeit > 1000) {
          lichtZeit = jetzt;
          const licht = lichtPruefen(bild, state.e.bereich).hinweis;
          if (licht !== state.licht) publish({ licht });
        }
      } catch (error) { publish({ fehler: error instanceof Error ? error.message : String(error) }); }
    }, 100);
  } catch (error) {
    if (stream && state.stream !== stream) stream.getTracks().forEach((t) => t.stop());
    if (request !== anfrage || gen !== generation) return;
    stopKamera();
    publish({ fehler: error instanceof Error ? error.message : String(error) });
  }
}

export function kameraEinstellen(e: KameraEinstellungen): void {
  if (!db) return;
  einstellungenSpeichern(e, db.name);
  if (e.modellAus !== state.e.modellAus || JSON.stringify(e.bereich) !== JSON.stringify(state.e.bereich)) stopModell();
  publish({ e });
  aktuellerErkenner();
}

export function leereSchaleAufnehmen(): void {
  if (!state.stream) return;
  stopModell();
  sammlung = [];
  publish({ sammelt: true, meldung: null, rahmen: [], wuerfe: [] });
}

export function wuerfelEinmessen(): void {
  const bild = letztesBild;
  const hg = erkennen?.aktuellerHintergrund ?? state.hintergrund;
  if (!bild || !hg || bild.breite !== hg.breite || bild.hoehe !== hg.hoehe) { publish({ meldung: 'erst-leer' }); return; }
  const a = auswerten(bild, hg, { ...state.e, wuerfelFlaeche: null, wuerfelFlaechen: [] });
  if (a.randBeruehrt) { publish({ meldung: 'hand-weg' }); return; }
  if (a.wuerfel.length !== 1) { publish({ meldung: 'genau-einer', anzahl: a.wuerfel.length }); return; }
  kameraEinstellen({ ...state.e, wuerfelFlaeche: a.wuerfel[0]!.flaeche });
  publish({ meldung: 'eingemessen' });
}

export function anlernSatzWaehlen(id: string | null): void {
  if (id && !kontextSaetze().some((satz) => satz.id === id)) return;
  stopModell();
  publish({ anlernenSatzId: id });
  aktuellerErkenner(true);
}

function vorschaubild(original: Bild, w: GefundenerWuerfel): string {
  const quelle = document.createElement('canvas');
  quelle.width = original.breite; quelle.height = original.hoehe;
  const q = quelle.getContext('2d');
  if (!q) return '';
  q.putImageData(new ImageData(new Uint8ClampedArray(original.daten), original.breite, original.hoehe), 0, 0);
  const ziel = document.createElement('canvas'); ziel.width = 96; ziel.height = 96;
  const ctx = ziel.getContext('2d');
  if (!ctx) return '';
  const x = Math.max(0, (w.rahmen.x - w.rahmen.b * 0.2) * original.breite);
  const y = Math.max(0, (w.rahmen.y - w.rahmen.h * 0.2) * original.hoehe);
  ctx.drawImage(quelle, x, y, Math.min(original.breite - x, w.rahmen.b * 1.4 * original.breite), Math.min(original.hoehe - y, w.rahmen.h * 1.4 * original.hoehe), 0, 0, 96, 96);
  return ziel.toDataURL('image/jpeg', 0.8);
}

/** Personal templates have priority. Shared templates are only suggestions, never secure matches. */
function wertVorschlag(original: Bild, gefunden: GefundenerWuerfel, satz: WuerfelSatz | undefined, kameraId: string | null) {
  if (!satz) return { wert: null, guete: 0, sicher: false, quelle: undefined };
  const muster = satz.kameraId === kameraId ? satz.muster : [];
  const l = lesen(muster.length ? drehungen(original, gefunden, satz.art) : [], muster, satz.art);
  const global = l.sicher ? null : globalLesen(original, gefunden, satz.art);
  return global ? { ...global, sicher: false, quelle: 'global' as const }
    : { ...l, quelle: l.wert === null ? undefined : 'lokal' as const };
}

/** Gemeinsamer Eingang für die echte Bildschleife und synthetische Integrationsprüfungen. */
export function empfangeKameraWurf(a: Auswertung, original: Bild): void {
  if (!state.stream) return;
  publish({ status: 'wurf', rahmen: a.wuerfel, anzahl: a.wuerfel.length });
  if (state.wuerfe.length >= MAX_WUERFE) { publish({ meldung: 'voll' }); return; }
  const saetze = kontextSaetze().filter((s) => s.kameraId === state.e.geraetId);
  const training = kontextSaetze().find((s) => s.id === state.anlernenSatzId);
  const wuerfel = a.wuerfel.map((gefunden): KameraWuerfel => {
    const z = training ? null : zuordnen(gefunden, saetze);
    const satz = training ?? saetze.find((s) => s.id === z?.satzId);
    const art = satz?.art ?? 'w20';
    const l = wertVorschlag(original, gefunden, satz, state.e.geraetId);
    return { id: crypto.randomUUID(), gefunden, bild: vorschaubild(original, gefunden), satzId: satz?.id ?? null,
      spieler: satz?.spieler ?? '', heldId: satz?.heldId ?? null, art, wert: l.wert,
      sicher: !!z?.sicher && l.sicher && !a.anzahlUnsicher, guete: l.guete, quelle: l.quelle, auslassen: gefunden.liegtNoch && !training, erledigt: false };
  });
  if (!training && wuerfel.every((w) => w.auslassen)) return;
  const zuViele = new Set(state.saetze.filter((satz) => wuerfel.filter((w) => w.satzId === satz.id).length > satz.anzahl).map((satz) => satz.id));
  for (const w of wuerfel) if (w.satzId && zuViele.has(w.satzId)) w.sicher = false;
  const wurf: KameraWurf = { id: crypto.randomUUID(), zeit: new Date().toISOString(), sitzungId, abenteuerId, kameraId: state.e.geraetId,
    anlernenSatzId: training?.id ?? null, unsicher: a.anzahlUnsicher || zuViele.size > 0, original, wuerfel };
  publish({ wuerfe: [wurf, ...state.wuerfe], meldung: null });
  if (!training && !state.e.modellAus && state.modellStatus !== 'nicht-verfuegbar' && wuerfel.some((w) => !w.auslassen && !w.sicher) && modellQueue.length < MAX_WUERFE) {
    modellQueue.push({wurf, bereich: {...state.e.bereich}});
    void modellWarteschlange();
  }
}

export function korrigiereKameraWuerfel(wurfId: string, id: string, change: Partial<Pick<KameraWuerfel, 'satzId' | 'spieler' | 'heldId' | 'art' | 'wert' | 'auslassen'>>): void {
  if (inArbeit.has(wurfId)) return;
  publish({ wuerfe: state.wuerfe.map((wurf) => wurf.id !== wurfId ? wurf : { ...wurf, wuerfel: wurf.wuerfel.map((w) => {
    if (w.id !== id || w.erledigt) return w;
    let next = { ...w, ...change, sicher: false };
    if ('satzId' in change) {
      const satz = kontextSaetze().find((s) => s.id === change.satzId);
      if (satz) {
        const l = wertVorschlag(wurf.original, w.gefunden, satz, wurf.kameraId);
        next = { ...next, art: satz.art, spieler: satz.spieler, heldId: satz.heldId, wert: l.wert, guete: l.guete, quelle: l.quelle };
      }
    }
    if ('art' in change && change.art !== w.art) next = { ...next, satzId: null, wert: null, guete: 0, quelle: undefined };
    if ('wert' in change) next = { ...next, quelle: undefined, guete: 0 };
    return next;
  }) } ) });
}

/** The user explicitly selects the type first; never guess a die type or owner from the global library. */
export function globalenWertVorschlagen(wurfId: string, id: string): boolean {
  if (inArbeit.has(wurfId)) return false;
  const wurf = state.wuerfe.find((x) => x.id === wurfId), w = wurf?.wuerfel.find((x) => x.id === id);
  if (!wurf || !w || w.erledigt || w.auslassen || w.wert !== null) return false;
  const l = globalLesen(wurf.original, w.gefunden, w.art);
  if (!l) return false;
  publish({ wuerfe: state.wuerfe.map((x) => x.id !== wurfId ? x : { ...x, wuerfel: x.wuerfel.map((die) => die.id !== id ? die : { ...die, ...l, sicher: false, quelle: 'global' }) }) });
  return true;
}

/** Separate, explicit opt-in; regular roll confirmation never sends descriptors. */
export async function teileKameraMuster(wurfId: string, id: string, erwarteteArt: WuerfelArt, erwarteterWert: number, locale: 'de' | 'en' = 'de') {
  const target = db, wurf = state.wuerfe.find((x) => x.id === wurfId), w = wurf?.wuerfel.find((x) => x.id === id);
  if (!target?.accountId || target.syncSignal.aborted || !wurf || inArbeit.has(wurfId) || !w || wurf.unsicher || wurf.wuerfel.length !== 1 ||
    w.erledigt || w.auslassen || w.gefunden.liegtNoch || w.art !== erwarteteArt || w.wert !== erwarteterWert || !gueltigerWert(w.art, erwarteterWert))
    throw new Error(locale === 'de' ? 'Bitte einen einzelnen, neuen Würfel mit geprüftem Wert auswählen.' : 'Select one new die with a verified value.');
  const merkmal = globalesMerkmal(wurf.original, w.gefunden, w.art);
  if (!merkmal) throw new Error(locale === 'de' ? 'Kein ausreichend klares isoliertes Würfelmerkmal. Bitte erneut aufnehmen.' : 'No sufficiently clear isolated die descriptor. Capture again.');
  return teileGlobalesMuster(target.accountId, { format: GLOBAL_MUSTER_FORMAT, art: w.art, wert: erwarteterWert, merkmal }, target.syncSignal);
}

export function verwerfeKameraWurf(id: string): void {
  if (!inArbeit.has(id)) publish({ wuerfe: state.wuerfe.filter((w) => w.id !== id), meldung: null });
}

export async function speichereWuerfelSatz(satz: WuerfelSatz): Promise<void> {
  const target = db;
  if (!target) return;
  if (!satz.spieler.trim() || !Number.isInteger(satz.anzahl) || satz.anzahl < 1 || satz.anzahl > 30) throw new Error('Spieler und Anzahl 1–30 angeben.');
  await target.transaction('rw', target.wuerfelsaetze, async () => {
    const alt = await target.wuerfelsaetze.get(satz.id);
    await target.wuerfelsaetze.put({ ...(alt ?? satz), spieler: satz.spieler.trim(), heldId: satz.heldId,
      bezeichnung: satz.bezeichnung.trim(), anzahl: satz.anzahl, art: satz.art,
      ...(!alt || alt.art !== satz.art ? { muster: [], farbe: null, farbProben: 0, flaeche: null } : {}), geaendert: new Date().toISOString() });
  });
}

export async function loescheWuerfelSatz(id: string): Promise<void> {
  const target = db;
  if (!target) return;
  await target.wuerfelsaetze.delete(id);
  if (db === target && state.anlernenSatzId === id) publish({ anlernenSatzId: null });
}

/** Nur die ausgewählten, gültigen Würfel werden bestätigt und nachgelernt. */
export async function uebernehmeKameraGruppe(wurfId: string, ids: string[], prozent: boolean, locale: 'de' | 'en' = 'de'): Promise<void> {
  const target = db;
  const wurf = state.wuerfe.find((w) => w.id === wurfId);
  if (!target || !wurf || inArbeit.has(wurfId)) return;
  const auswahl = wurf.wuerfel.filter((w) => ids.includes(w.id) && !w.auslassen && !w.erledigt);
  if (!auswahl.length || auswahl.some((w) => !w.spieler.trim() || w.wert === null || !gueltigerWert(w.art, w.wert))) throw new Error(locale === 'de' ? 'Bitte Spieler und gültige Werte prüfen.' : 'Please check the player and valid values.');
  const spieler = auswahl[0]!.spieler.trim(), heldId = auswahl[0]!.heldId;
  if (auswahl.some((w) => w.spieler.trim() !== spieler || w.heldId !== heldId)) throw new Error(locale === 'de' ? 'Ein Wurf gehört genau einem Spieler.' : 'A roll belongs to one player.');
  if (heldId && passendeHelden !== null && !passendeHelden.has(heldId)) throw new Error(locale === 'de' ? 'Der Held gehört nicht zum gewählten Regelsystem.' : 'The hero does not belong to the selected rules system.');
  if (wurf.anlernenSatzId && auswahl.some((w) => w.satzId !== wurf.anlernenSatzId)) throw new Error(locale === 'de' ? 'Bitte die Würfel dem gewählten Anlernsatz zuordnen.' : 'Please assign the dice to the selected training set.');
  let wuerfel: WurfWert[] = auswahl.map((w) => ({ art: w.art, wert: w.wert! }));
  if (prozent) {
    const zehn = auswahl.filter((w) => w.art === 'w10z');
    const eins = auswahl.filter((w) => w.art === 'w10');
    if (auswahl.length !== 2 || zehn.length !== 1 || eins.length !== 1) throw new Error(locale === 'de' ? 'W100 braucht genau einen Zehner- und einen Einerwürfel.' : 'A d100 needs exactly one tens die and one units die.');
    wuerfel = [{ art: 'w100', wert: w100Wert(zehn[0]!.wert!, eins[0]!.wert!) }];
  }
  const gen = generation;
  inArbeit.add(wurfId);
  try {
    await target.transaction('rw', target.meta, target.docs, target.wuerfelsaetze, async () => {
      if (!wurf.anlernenSatzId) {
        const key = `${wurf.id}:${auswahl.map((w) => w.id).join(',')}`;
        if (!bestaetigungsIds.has(key)) bestaetigungsIds.set(key, crypto.randomUUID());
        await bestaetigeWurf(target, { id: bestaetigungsIds.get(key)!, zeit: wurf.zeit, sitzungId: wurf.sitzungId, abenteuerId: wurf.abenteuerId, spieler, heldId, wuerfel, locale });
      }
      for (const w of auswahl) {
        if (!w.satzId) continue;
        const satz = await target.wuerfelsaetze.get(w.satzId);
        if (!satz || satz.art !== w.art || satz.spieler !== w.spieler || satz.heldId !== w.heldId) {
          if (wurf.anlernenSatzId) throw new Error(locale === 'de' ? 'Der Anlernsatz wurde inzwischen geändert oder gelöscht. Bitte neu anlernen.' : 'The training set has changed or was deleted. Please start training again.');
          continue;
        }
        // Nur bewusstes Anlernen ersetzt eine Kalibrierung für eine andere Kamera.
        if (!wurf.anlernenSatzId && satz.kameraId !== wurf.kameraId) continue;
        await target.wuerfelsaetze.put(messungUebernehmen(satz, w.gefunden, w.wert, musterAus(wurf.original, w.gefunden, w.art), wurf.kameraId));
      }
    });
    const uebernommen = new Set(auswahl.map((w) => w.id));
    if (generation === gen) publish({ wuerfe: state.wuerfe.map((x) => x.id !== wurfId ? x : { ...x, wuerfel: x.wuerfel.map((w) => uebernommen.has(w.id) ? { ...w, erledigt: true } : w) })
      // Für eine Teilbestätigung ausgelassene neue Würfel bleiben zur späteren Prüfung erhalten.
      .filter((x) => x.wuerfel.some((w) => !w.erledigt && (!w.auslassen || !w.gefunden.liegtNoch))) });
  } finally { inArbeit.delete(wurfId); }
}
