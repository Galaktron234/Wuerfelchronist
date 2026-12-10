import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { Sitzung } from '@wuerfelchronist/shared';
import { AppContext, type AppState } from '../src/lib/app-context';
import { getRecordingState, startRecording, stopRecording } from '../src/lib/aufnahme';
import { activateAccountStore, store } from '../src/lib/store';
import { AufnahmeKnopf } from '../src/views/Aufnahme';

class Recorder {
  static instances: Recorder[] = [];
  static isTypeSupported() { return true; }
  state = 'inactive';
  mimeType = 'audio/webm';
  ondataavailable: ((event: BlobEvent) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  constructor() { Recorder.instances.push(this); }
  start() { this.state = 'recording'; }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['final chunk']) } as BlobEvent);
    queueMicrotask(() => this.onstop?.());
  }
}

const trackStop = vi.fn();
const stream = { getTracks: () => [{ stop: trackStop }] } as unknown as MediaStream;
const getUserMedia = vi.fn();

beforeEach(async () => {
  await activateAccountStore(`test-${crypto.randomUUID()}`);
  Recorder.instances = [];
  trackStop.mockClear();
  getUserMedia.mockReset().mockResolvedValue(stream);
  vi.stubGlobal('MediaRecorder', Recorder);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  await store.saveDoc({ id: 'session', type: 'sitzung', system: 'dsa5', parentId: 'adventure', deleted: false, data: Sitzung.parse({ start: new Date().toISOString() }) });
});
afterEach(async () => {
  await act(async () => { await stopRecording().catch(() => undefined); });
  cleanup();
  await store.delete();
  vi.unstubAllGlobals();
});

describe('Aufnahme bleibt an den Spielabend gebunden', () => {
  it('läuft beim Navigieren weiter und wartet beim Stoppen auf den letzten gespeicherten Chunk', async () => {
    const doc = (await store.docs.get('session'))!;
    const context = { locale: 'de' } as AppState;
    const view = render(<AppContext.Provider value={context}><AufnahmeKnopf sitzung={{ id: doc.id, doc, data: doc.data as unknown as Sitzung }} /></AppContext.Provider>);
    fireEvent.click(view.getByRole('button', { name: 'Aufnahme starten' }));
    await waitFor(() => expect(getRecordingState().status).toBe('recording'));
    view.unmount();
    expect(Recorder.instances[0]?.state).toBe('recording');
    expect(trackStop).not.toHaveBeenCalled();
    await stopRecording('session');
    expect(getRecordingState().status).toBe('idle');
    expect(trackStop).toHaveBeenCalledOnce();
    expect(await store.audio.where('sitzungId').equals('session').count()).toBe(1);
    expect((await store.docs.get('session'))?.data.ereignisse).toEqual(expect.arrayContaining([expect.objectContaining({ text: 'Aufnahme beendet' })]));
  });

  it('schließt eine verspätete Mikrofonfreigabe nach Abmelden statt sie im neuen Konto zu starten', async () => {
    let grant!: (stream: MediaStream) => void;
    getUserMedia.mockReturnValueOnce(new Promise<MediaStream>((resolve) => { grant = resolve; }));
    const pending = startRecording('session');
    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    await stopRecording();
    grant(stream);
    await pending;
    expect(trackStop).toHaveBeenCalledOnce();
    expect(Recorder.instances).toHaveLength(0);
    expect(getRecordingState().status).toBe('idle');
  });

  it('erhält den neuen Recorder, wenn ein abgebrochener Start derselben Sitzung verspätet scheitert', async () => {
    let rejectOld!: (reason: unknown) => void;
    getUserMedia.mockReturnValueOnce(new Promise<MediaStream>((_resolve, reject) => { rejectOld = reject; }));
    const old = startRecording('session').catch((error: unknown) => error);
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledOnce());
    await stopRecording();
    await startRecording('session');
    rejectOld(new Error('Alte Mikrofonfreigabe abgelehnt'));
    expect(await old).toBeInstanceOf(Error);
    expect(getRecordingState().status).toBe('recording');
    expect(trackStop).not.toHaveBeenCalled();

    await stopRecording();
    expect(Recorder.instances[0]?.state).toBe('inactive');
    expect(trackStop).toHaveBeenCalledOnce();
    expect(getRecordingState().status).toBe('idle');
    expect(await store.audio.where('sitzungId').equals('session').count()).toBe(1);
  });

  it('schließt nur den alten Stream bei einer verspäteten Freigabe nach erneutem Start', async () => {
    let grantOld!: (stream: MediaStream) => void;
    const oldTrackStop = vi.fn();
    const oldStream = { getTracks: () => [{ stop: oldTrackStop }] } as unknown as MediaStream;
    getUserMedia.mockReturnValueOnce(new Promise<MediaStream>((resolve) => { grantOld = resolve; }));
    const old = startRecording('session');
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledOnce());
    await stopRecording();
    await startRecording('session');
    grantOld(oldStream);
    await old;
    expect(oldTrackStop).toHaveBeenCalledOnce();
    expect(trackStop).not.toHaveBeenCalled();
    expect(Recorder.instances).toHaveLength(1);
    expect(getRecordingState().status).toBe('recording');
    await stopRecording();
    expect(trackStop).toHaveBeenCalledOnce();
    expect(getRecordingState().status).toBe('idle');
  });

  it('räumt einen fehlgeschlagenen Recorderstart auf und lässt einen neuen Start zu', async () => {
    const start = vi.spyOn(Recorder.prototype, 'start').mockImplementationOnce(() => { throw new Error('Recorderstart fehlgeschlagen'); });
    await expect(startRecording('session')).rejects.toThrow('Recorderstart fehlgeschlagen');
    expect(trackStop).toHaveBeenCalledOnce();
    expect(getRecordingState()).toMatchObject({ status: 'idle', error: 'Recorderstart fehlgeschlagen' });
    start.mockRestore();
    await startRecording('session');
    expect(getRecordingState().status).toBe('recording');
    await stopRecording();
    expect(trackStop).toHaveBeenCalledTimes(2);
    expect(getRecordingState().status).toBe('idle');
  });
});
