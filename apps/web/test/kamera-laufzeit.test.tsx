import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sitzung } from '@wuerfelchronist/shared';
import { AppContext, type AppState } from '../src/lib/app-context';
import { activateAccountStore, LocalStore } from '../src/lib/store';
import { auswerten, STANDARD } from '../src/lib/wuerfel/erkennung';
import * as kamera from '../src/lib/wuerfel/kamera';
import {
  anlernSatzWaehlen, empfangeKameraWurf, getKameraSnapshot, initialisiereKamera, kameraKontext,
  korrigiereKameraWuerfel, speichereWuerfelSatz, starteKamera, stopKamera, teileKameraMuster, uebernehmeKameraGruppe,
} from '../src/lib/wuerfel/laufzeit';
import { musterAus, type WuerfelArt } from '../src/lib/wuerfel/lesen';
import { messungUebernehmen, neuerSatz } from '../src/lib/wuerfel/saetze';
import { bestaetigeWurf, leseBestaetigteWuerfe, verwerfeWurf } from '../src/lib/wuerfel/wuerfe';
import { KameraStatus, KameraWurfProtokoll, WuerfelKameraView } from '../src/views/WuerfelKamera';
import { szene } from './wuerfelbild';

const opened: LocalStore[] = [];
const context = { locale: 'de', go: vi.fn() } as unknown as AppState;
const media = { getUserMedia: vi.fn(), enumerateDevices: vi.fn() };
const mediaDescriptor = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
const nativeClone = globalThis.structuredClone;
// Node's structuredClone returns host-realm typed arrays; real IndexedDB deserializes
// into the caller's realm. Match that browser behaviour for Dexie's intrinsic cache.
function localRealm(value: unknown): unknown {
  if (Object.prototype.toString.call(value) === '[object Float32Array]') return new Float32Array(value as Float32Array);
  if (Array.isArray(value)) return value.map(localRealm);
  if (value && Object.prototype.toString.call(value) === '[object Object]')
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, localRealm(item)]));
  return value;
}
const stream = () => {
  const track = { stop: vi.fn(), getSettings: () => ({ deviceId: 'kamera:A' }), addEventListener: vi.fn() };
  return { track, value: { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream };
};
let capture: ReturnType<typeof stream>;
const fresh = () => { const db = new LocalStore(`kamera-${crypto.randomUUID()}`); opened.push(db); return db; };
const account = async () => {
  const db = await activateAccountStore(crypto.randomUUID());
  opened.push(db); return db;
};
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
};
beforeEach(() => {
  capture = stream();
  localStorage.clear();
  media.getUserMedia.mockReset().mockResolvedValue(capture.value);
  media.enumerateDevices.mockReset().mockResolvedValue([{ kind: 'videoinput', deviceId: 'kamera:A', label: 'Testkamera' }]);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: media });
  vi.stubGlobal('structuredClone', (value: unknown) => localRealm(nativeClone(value)));
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  kameraKontext(null);
});
afterEach(async () => {
  cleanup(); stopKamera(); vi.restoreAllMocks(); vi.unstubAllGlobals();
  if (mediaDescriptor) Object.defineProperty(navigator, 'mediaDevices', mediaDescriptor);
  else Reflect.deleteProperty(navigator, 'mediaDevices');
  for (const db of opened.splice(0)) await db.delete();
});

async function start(db = fresh()) { await initialisiereKamera(db); await starteKamera(); return db; }
function frame(werte = [3]) {
  const original = szene({ seed: 9, wuerfel: werte.map((wert, index) => ({ x: 65 + index * 75, y: 120, r: 23, farbe: [180, 30, 38], wert })) });
  const auswertung = auswerten(original, szene({ seed: 9 }), STANDARD);
  expect(auswertung.wuerfel).toHaveLength(werte.length);
  return { original, auswertung };
}
function receive(werte = [3], old = false) {
  const { original, auswertung } = frame(werte);
  if (old) auswertung.wuerfel[0]!.liegtNoch = true;
  empfangeKameraWurf(auswertung, original);
  return getKameraSnapshot().wuerfe[0]!;
}
function correct(wurfId: string, index: number, art: WuerfelArt, wert: number, spieler = 'Mira') {
  const id = getKameraSnapshot().wuerfe.find((w) => w.id === wurfId)!.wuerfel[index]!.id;
  korrigiereKameraWuerfel(wurfId, id, { art, spieler });
  korrigiereKameraWuerfel(wurfId, id, { wert });
  return id;
}
async function set(db: LocalStore, cameraId = 'kamera:A') {
  const value = neuerSatz({ spieler: 'Mira', heldId: null, art: 'w6', anzahl: 1, bezeichnung: 'Rot', kameraId: cameraId });
  await db.wuerfelsaetze.put(value);
  await waitFor(() => expect(getKameraSnapshot().saetze.some((s) => s.id === value.id)).toBe(true));
  return value;
}
const view = (node: React.ReactNode) => render(<AppContext.Provider value={context}>{node}</AppContext.Provider>);

describe('Kontogebundener Kameradienst', () => {
  it('öffnet nach einem Stop während der Initialisierung keine verspätete Kamera', async () => {
    const loading = deferred<null>();
    vi.spyOn(kamera, 'hintergrundLaden').mockReturnValueOnce(loading.promise);
    const init = initialisiereKamera(fresh());
    const opening = starteKamera();
    stopKamera();
    loading.resolve(null);
    await Promise.all([init, opening]);
    expect(media.getUserMedia).not.toHaveBeenCalled();
    expect(getKameraSnapshot().status).toBe('aus');
  });

  it('schließt eine verspätete Browserfreigabe nach Stop', async () => {
    await initialisiereKamera(fresh());
    const request = deferred<MediaStream>();
    media.getUserMedia.mockReturnValueOnce(request.promise);
    const opening = starteKamera();
    await waitFor(() => expect(media.getUserMedia).toHaveBeenCalledOnce());
    stopKamera(); request.resolve(capture.value); await opening;
    expect(capture.track.stop).toHaveBeenCalledOnce();
    expect(getKameraSnapshot().stream).toBeNull();
  });

  it.each(['Geräteliste', 'Hintergrundspeicher'])('schließt erhaltene Tracks bei Fehler in %s', async (failure) => {
    const db = fresh(); await initialisiereKamera(db);
    if (failure === 'Geräteliste') media.enumerateDevices.mockRejectedValueOnce(new Error('Gerätefehler'));
    else vi.spyOn(db, 'setMeta').mockRejectedValueOnce(new Error('Speicherfehler'));
    await starteKamera();
    expect(capture.track.stop).toHaveBeenCalledOnce();
    expect(getKameraSnapshot().stream).toBeNull();
    expect(getKameraSnapshot().fehler).toContain('fehler');
    expect(kamera.einstellungenLaden(db.name).geraetId).toBeNull();
  });

  it('bleibt beim Verlassen der Kameraansicht aktiv und lässt sich global stoppen', async () => {
    await start(await account());
    const cameraView = view(<WuerfelKameraView />);
    cameraView.unmount();
    expect(getKameraSnapshot().stream).toBe(capture.value);
    expect(capture.track.stop).not.toHaveBeenCalled();
    const status = view(<KameraStatus />);
    expect(status.getByText('Würfelkamera läuft')).toBeDefined();
    fireEvent.click(status.getByRole('button', { name: 'Kamera aus' }));
    expect(capture.track.stop).toHaveBeenCalledOnce();
    expect(getKameraSnapshot().stream).toBeNull();
  });

  it('trennt Kamera, Bilder und Vorlagen beim Kontowechsel', async () => {
    const first = await start(); await set(first); receive();
    const second = fresh(); await initialisiereKamera(second);
    expect(capture.track.stop).toHaveBeenCalledOnce();
    expect(getKameraSnapshot()).toMatchObject({ konto: second.name, stream: null, wuerfe: [], saetze: [] });
    expect(await first.wuerfelsaetze.count()).toBe(1);
    expect(await second.wuerfelsaetze.count()).toBe(0);
  });

  it('erhält gleichzeitig gelernte Muster beim Speichern älterer Formulardaten', async () => {
    const db = await start(), initial = await set(db), { original, auswertung } = frame();
    const learned = messungUebernehmen(initial, auswertung.wuerfel[0]!, 3, musterAus(original, auswertung.wuerfel[0]!, 'w6'), 'kamera:A');
    await db.wuerfelsaetze.put(learned);
    await speichereWuerfelSatz({ ...initial, bezeichnung: 'Rot neu', anzahl: 2 });
    const saved = (await db.wuerfelsaetze.get(initial.id))!;
    expect(saved).toMatchObject({ bezeichnung: 'Rot neu', anzahl: 2, farbProben: 1 });
    expect(saved.muster).toEqual(learned.muster);
    expect(saved.farbe).toEqual(learned.farbe);
  });
});

describe('Vortrainierte Erkennung – isolierte Kamerasitzungen', () => {
  function workers() {
    const instances: FakeWorker[] = [];
    class FakeWorker {
      onmessage: ((ev: {data: unknown}) => void) | null = null;
      onerror: ((ev: {message: string}) => void) | null = null;
      onmessageerror: (() => void) | null = null;
      postMessage = vi.fn();
      terminate = vi.fn();
      constructor() { instances.push(this); }
      reply(wurf: ReturnType<typeof receive>, wert: number) {
        const id = this.postMessage.mock.calls.at(-1)?.[0].id;
        this.onmessage?.({data:{id,lesungen: [{rahmen: wurf.wuerfel[0]!.gefunden.rahmen, art:'w6',wert,guete:.9}]}});
      }
    }
    vi.stubGlobal('Worker', FakeWorker);
    return instances;
  }
  it('übernimmt einen Modellvorschlag ohne Anlernen, aber nie als bestätigten Spielwurf', async () => {
    const instances=workers(), db=await start(), wurf=receive();
    expect(instances).toHaveLength(1);
    instances[0]!.reply(wurf,3);
    await waitFor(()=>expect(getKameraSnapshot().wuerfe[0]!.wuerfel[0]).toMatchObject({art:'w6',wert:3,quelle:'modell',sicher:false,spieler:'',satzId:null}));
    expect(await leseBestaetigteWuerfe(db)).toEqual([]);
  });
  it('überschreibt keine manuelle Korrektur durch eine verspätete Modellausgabe', async () => {
    const instances=workers(); await start(); const wurf=receive();
    correct(wurf.id,0,'w6',5);
    instances[0]!.reply(wurf,3);
    await waitFor(()=>expect(getKameraSnapshot().modellStatus).toBe('bereit'));
    expect(getKameraSnapshot().wuerfe[0]!.wuerfel[0]).toMatchObject({art:'w6',wert:5,spieler:'Mira'});
  });
  it('verarbeitet zwei Würfe seriell im selben Worker, ohne sie zu vertauschen', async () => {
    const instances=workers(); await start(); const a=receive([2]), b=receive([4]);
    expect(instances).toHaveLength(1); expect(instances[0]!.postMessage).toHaveBeenCalledTimes(1);
    instances[0]!.reply(a,2);
    await waitFor(()=>expect(instances[0]!.postMessage).toHaveBeenCalledTimes(2));
    instances[0]!.reply(b,4);
    await waitFor(()=>expect(getKameraSnapshot().wuerfe.map(w=>w.wuerfel[0]!.wert)).toEqual([4,2]));
  });
  it('verwirft alte Ergebnisse beim Konto- und Abenteuerwechsel', async () => {
    const instances=workers(); await start(); const a=receive();
    const old=instances[0]!, late=old.onmessage;
    await start(fresh()); const b=receive();
    expect(old.terminate).toHaveBeenCalledOnce(); expect(instances).toHaveLength(2);
    late?.({data:{id:1,lesungen:[{rahmen:a.wuerfel[0]!.gefunden.rahmen,art:'w6',wert:6,guete:.99}]}});
    expect(getKameraSnapshot().wuerfe.map(w=>w.id)).toEqual([b.id]);
    const current=instances[1]!; kameraKontext('new-session',[],'new-adventure');
    expect(current.terminate).toHaveBeenCalledOnce();
    expect(getKameraSnapshot().modellStatus).toBe('wartet');
  });
  it('fehlende Gewichte beenden nur den Modellworker und lassen manuelle Würfe zu', async () => {
    const instances=workers(), db=await start(), wurf=receive();
    instances[0]!.onmessage?.({data:{id:1,fehler:'HTTP 404'}});
    expect(getKameraSnapshot().modellStatus).toBe('nicht-verfuegbar');
    expect(getKameraSnapshot().stream).not.toBeNull();
    const id=correct(wurf.id,0,'w6',5);
    await uebernehmeKameraGruppe(wurf.id,[id],false);
    expect((await leseBestaetigteWuerfe(db))[0]!.wuerfel).toEqual([{art:'w6',wert:5}]);
  });
});

describe('Prüfen, Anlernen und Bestätigen', () => {
  it('lernt gültige Werte aus dem ursprünglichen Bild ohne Spielwurf oder Log', async () => {
    const db = await start(), satz = await set(db);
    anlernSatzWaehlen(satz.id);
    const wurf = receive();
    korrigiereKameraWuerfel(wurf.id, wurf.wuerfel[0]!.id, { wert: 3 });
    await uebernehmeKameraGruppe(wurf.id, [wurf.wuerfel[0]!.id], false);
    const learned = (await db.wuerfelsaetze.get(satz.id))!;
    expect(learned.farbProben).toBe(1);
    expect(learned.muster[0]).toEqual({ wert: 3, daten: musterAus(wurf.original, wurf.wuerfel[0]!.gefunden, 'w6') });
    expect(await leseBestaetigteWuerfe(db)).toEqual([]);
    expect(await db.docs.count()).toBe(0);
    expect(getKameraSnapshot().wuerfe).toEqual([]);
  });

  it.each(['gelöscht', 'geändert'])('behält eine Trainingsmessung, wenn ihr Satz inzwischen %s wurde', async (mutation) => {
    const db = await start(), satz = await set(db);
    anlernSatzWaehlen(satz.id); const wurf = receive();
    korrigiereKameraWuerfel(wurf.id, wurf.wuerfel[0]!.id, { wert: 3 });
    if (mutation === 'gelöscht') await db.wuerfelsaetze.delete(satz.id);
    else await db.wuerfelsaetze.update(satz.id, { spieler: 'Andere Person' });
    await expect(uebernehmeKameraGruppe(wurf.id, [wurf.wuerfel[0]!.id], false)).rejects.toThrow('geändert oder gelöscht');
    expect(getKameraSnapshot().wuerfe[0]!.wuerfel[0]!.erledigt).toBe(false);
    expect(await leseBestaetigteWuerfe(db)).toEqual([]);
  });

  it('überschreibt fremde Kameravorlagen nur durch bewusstes Anlernen', async () => {
    const db = await start(), satz = await set(db, 'kamera:B'), { original, auswertung } = frame();
    const calibrated = messungUebernehmen(satz, auswertung.wuerfel[0]!, 2, musterAus(original, auswertung.wuerfel[0]!, 'w6'), 'kamera:B');
    await db.wuerfelsaetze.put(calibrated);
    await waitFor(() => expect(getKameraSnapshot().saetze[0]!.muster).toHaveLength(1));
    const normal = receive();
    korrigiereKameraWuerfel(normal.id, normal.wuerfel[0]!.id, { satzId: satz.id });
    korrigiereKameraWuerfel(normal.id, normal.wuerfel[0]!.id, { wert: 4 });
    await uebernehmeKameraGruppe(normal.id, [normal.wuerfel[0]!.id], false);
    expect(await db.wuerfelsaetze.get(satz.id)).toEqual(calibrated);
    expect((await leseBestaetigteWuerfe(db))[0]!.wuerfel).toEqual([{ art: 'w6', wert: 4 }]);
    anlernSatzWaehlen(satz.id); const training = receive();
    korrigiereKameraWuerfel(training.id, training.wuerfel[0]!.id, { wert: 5 });
    await uebernehmeKameraGruppe(training.id, [training.wuerfel[0]!.id], false);
    expect(await db.wuerfelsaetze.get(satz.id)).toMatchObject({ kameraId: 'kamera:A', farbProben: 1 });
    expect((await db.wuerfelsaetze.get(satz.id))!.muster.map((m) => m.wert)).toEqual([5]);
  });

  it('rollt Bestätigung und Log gemeinsam zurück, wenn Nachlernen fehlschlägt', async () => {
    const db = await start(), satz = await set(db);
    await db.saveDoc({ id: 's:1', type: 'sitzung', system: 'dsa5', parentId: 'a:1', deleted: false, data: Sitzung.parse({ start: new Date().toISOString() }) });
    kameraKontext('s:1'); const wurf = receive();
    korrigiereKameraWuerfel(wurf.id, wurf.wuerfel[0]!.id, { satzId: satz.id });
    korrigiereKameraWuerfel(wurf.id, wurf.wuerfel[0]!.id, { wert: 6 });
    vi.spyOn(db.wuerfelsaetze, 'put').mockRejectedValueOnce(new Error('voll'));
    await expect(uebernehmeKameraGruppe(wurf.id, [wurf.wuerfel[0]!.id], false)).rejects.toThrow('voll');
    expect(await leseBestaetigteWuerfe(db)).toEqual([]);
    expect((await db.docs.get('s:1'))!.data.ereignisse).toEqual([]);
    expect(getKameraSnapshot().wuerfe[0]!.wuerfel[0]!.erledigt).toBe(false);
    await uebernehmeKameraGruppe(wurf.id, [wurf.wuerfel[0]!.id], false);
    expect(await leseBestaetigteWuerfe(db)).toHaveLength(1);
    expect((await db.docs.get('s:1'))!.data.ereignisse).toHaveLength(1);
  });

  it('bestätigt neue Würfel in Bildreihenfolge und lässt bereits liegende Würfel aus', async () => {
    const db = await start(), wurf = receive([2, 4, 6], true);
    wurf.wuerfel.forEach((_, index) => correct(wurf.id, index, 'w6', [2, 4, 6][index]!));
    expect(wurf.wuerfel[0]!.auslassen).toBe(true);
    expect(await leseBestaetigteWuerfe(db)).toEqual([]);
    await uebernehmeKameraGruppe(wurf.id, wurf.wuerfel.map((w) => w.id).reverse(), false);
    expect((await leseBestaetigteWuerfe(db))[0]!.wuerfel.map((w) => w.wert)).toEqual([4, 6]);
    expect(getKameraSnapshot().wuerfe).toEqual([]);
  });

  it('erhält bewusst ausgelassene neue Würfel nach Teilbestätigung', async () => {
    const db = await start(), wurf = receive([2, 4]);
    const first = correct(wurf.id, 0, 'w6', 2), second = correct(wurf.id, 1, 'w6', 4);
    korrigiereKameraWuerfel(wurf.id, second, { auslassen: true });
    await uebernehmeKameraGruppe(wurf.id, [first, second], false);
    expect(getKameraSnapshot().wuerfe[0]!.wuerfel[1]!.erledigt).toBe(false);
    korrigiereKameraWuerfel(wurf.id, second, { auslassen: false });
    await uebernehmeKameraGruppe(wurf.id, [second], false);
    expect((await leseBestaetigteWuerfe(db)).map((w) => w.wuerfel[0]!.wert)).toEqual([4, 2]);
    expect(getKameraSnapshot().wuerfe).toEqual([]);
  });
});

describe('Kameraoberfläche', () => {
  it('legt einen W6-Satz an, lernt Seiten und korrigiert einen Vorschlag vor der Bestätigung', async () => {
    const db = await start(await account());
    const ui = view(<WuerfelKameraView />), form = within(ui.getByRole('form', { name: 'Würfelsatz anlegen' }));
    fireEvent.change(form.getByLabelText('Spieler'), { target: { value: 'Mira' } });
    fireEvent.change(form.getByLabelText('Würfelart'), { target: { value: 'w6' } });
    fireEvent.change(form.getByLabelText('Anzahl'), { target: { value: '1' } });
    fireEvent.click(form.getByRole('button', { name: 'Würfelsatz anlegen' }));
    await waitFor(() => expect(getKameraSnapshot().saetze).toHaveLength(1));
    const satz = getKameraSnapshot().saetze[0]!;
    for (let wert = 1; wert <= 6; wert++) {
      await act(async () => { anlernSatzWaehlen(satz.id); receive([wert]); });
      fireEvent.change(ui.getByLabelText('Wert 1'), { target: { value: String(wert) } });
      fireEvent.click(ui.getByRole('button', { name: 'Muster übernehmen · Mira' }));
      await waitFor(() => expect(getKameraSnapshot().wuerfe).toEqual([]));
    }
    await ui.findByText('Seiten bekannt 6/6');
    expect(await leseBestaetigteWuerfe(db)).toEqual([]);
    await act(async () => { anlernSatzWaehlen(null); receive([3]); });
    fireEvent.change(ui.getByLabelText('Wert 1'), { target: { value: '5' } });
    expect(await leseBestaetigteWuerfe(db)).toEqual([]);
    fireEvent.click(ui.getByRole('button', { name: 'Bestätigen · Mira' }));
    await waitFor(async () => expect((await leseBestaetigteWuerfe(db))[0]!.wuerfel).toEqual([{ art: 'w6', wert: 5 }]));
  });

  it('bestätigt ein bewusstes W100-Paar und lässt andere Würfel desselben Spielers offen', async () => {
    const db = await start(await account()), wurf = receive([9, 8, 4]);
    const tens = correct(wurf.id, 0, 'w10z', 0), units = correct(wurf.id, 1, 'w10', 10);
    correct(wurf.id, 2, 'w6', 4);
    const ui = view(<KameraWurfProtokoll />);
    expect((ui.getByRole('button', { name: 'Bestätigen · Mira' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(ui.getByLabelText('Als W100-Paar bestätigen'));
    fireEvent.click(ui.getByRole('button', { name: 'W100-Paar bestätigen · Mira' }));
    await waitFor(async () => expect((await leseBestaetigteWuerfe(db))[0]!.wuerfel).toEqual([{ art: 'w100', wert: 100 }]));
    const pending = getKameraSnapshot().wuerfe[0]!;
    expect(pending.wuerfel.filter((w) => w.erledigt).map((w) => w.id)).toEqual([tens, units]);
    fireEvent.click(await ui.findByRole('button', { name: 'Bestätigen · Mira' }));
    await waitFor(async () => expect(await leseBestaetigteWuerfe(db)).toHaveLength(2));
    expect((await leseBestaetigteWuerfe(db)).map((w) => w.wuerfel)).toEqual([[{ art: 'w6', wert: 4 }], [{ art: 'w100', wert: 100 }]]);
    expect(getKameraSnapshot().wuerfe).toEqual([]);
  });

  it('hält ältere offene Vorschläge trotz vieler verbrauchter Würfe zugänglich', async () => {
    const db = await start(await account());
    for (let i = 0; i < 32; i++) {
      await bestaetigeWurf(db, { id: `wurf:${i}`, zeit: new Date().toISOString(), sitzungId: null, heldId: null, spieler: i === 0 ? 'Alter offener Wurf' : 'Mira', wuerfel: [{ art: 'w6', wert: 3 }] });
      if (i > 0) await verwerfeWurf(db, `wurf:${i}`);
    }
    const ui = view(<KameraWurfProtokoll />);
    const old = await ui.findByText('Alter offener Wurf');
    const row = within(old.closest('li')!);
    fireEvent.click(row.getByRole('button', { name: 'Vorschlag verwerfen', hidden: true }));
    await waitFor(async () => expect((await leseBestaetigteWuerfe(db)).find((w) => w.id === 'wurf:0')!.verwendet).toBe(true));
  });
});


describe('Globale Beiträge bleiben eine getrennte, ausdrückliche Aktion', () => {
  it('sendet beim normalen Bestätigen nichts und überträgt beim Teilen ausschließlich das Merkmal', async () => {
    const fetch = vi.fn(async (_url: string, init?: RequestInit) => ({
      ok: true, json: async () => init?.method === 'POST' ? { status: 'eingereicht' } : { format: 1, revision: 'a'.repeat(64), muster: [] },
    }));
    vi.stubGlobal('fetch', fetch);
    const db = await start(await account());
    let wurf = receive();
    let id = correct(wurf.id, 0, 'w20', 3);
    await uebernehmeKameraGruppe(wurf.id, [id], false);
    expect(fetch.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);
    wurf = receive(); id = correct(wurf.id, 0, 'w20', 3);
    await expect(teileKameraMuster(wurf.id, id, 'w20', 4)).rejects.toThrow();
    await teileKameraMuster(wurf.id, id, 'w20', 3);
    const requests = fetch.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(requests).toHaveLength(1);
    expect(requests[0]![0]).toBe('/api/wuerfelmuster');
    expect(requests[0]![1]?.headers).toMatchObject({ 'x-wuerfelchronist-account': db.accountId });
    const payload = JSON.parse(String(requests[0]![1]?.body));
    expect(Object.keys(payload).sort()).toEqual(['art', 'format', 'merkmal', 'wert']);
    expect(payload.merkmal).toHaveLength(256);
    expect(payload.wert).toBe(3);
  });
});
