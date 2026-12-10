import { describe, expect, it, vi } from 'vitest';
import { globalerWert, type GlobalMuster, type GlobalMusterStand } from '@wuerfelchronist/shared';
import { globalerMusterCache } from '../src/lib/wuerfel/global-stand';
import { globaleDrehungen, globalesMerkmal } from '../src/lib/wuerfel/lesen';
import { auswerten, STANDARD } from '../src/lib/wuerfel/erkennung';
import { szene } from './wuerfelbild';

const template: GlobalMuster = { format: 1, art: 'w20', wert: 3, merkmal: Array.from({ length: 256 }, (_, i) => i % 2 ? 16 : -16) };
const first: GlobalMusterStand = { format: 1, revision: 'a'.repeat(64), muster: [template] };
const second: GlobalMusterStand = { format: 1, revision: 'b'.repeat(64), muster: [] };

describe('Globale Vorlagen offline und bei Kontowechsel', () => {
  it('liest einen gemeinsamen gespeicherten Stand nach Neustart offline und entfernt widerrufene Einträge online', async () => {
    let disk: unknown;
    const fetch = vi.fn(async () => first as unknown);
    const io = { lesen: async () => disk, speichern: async (s: GlobalMusterStand) => { disk = s; }, abrufen: fetch };
    await globalerMusterCache(io).laden('konto-a');
    expect(disk).toEqual(first);
    fetch.mockRejectedValueOnce(new Error('offline'));
    const neu = globalerMusterCache(io);
    await neu.laden('konto-b');
    expect(neu.snapshot()).toMatchObject({ stand: first, status: 'fehler', laedt: false });
    fetch.mockResolvedValueOnce(second);
    await neu.laden('konto-b');
    expect(neu.snapshot()).toMatchObject({ stand: second, status: 'aktuell' });
    expect(disk).toEqual(second);
  });
  it('behält gültige Daten bei ungültiger Antwort und nutzt Revisionen', async () => {
    const fetch = vi.fn(async (_k: string, _revision: string | undefined) => ({ format: 1, revision: first.revision, unveraendert: true } as unknown));
    const dienst = globalerMusterCache({ lesen: async () => first, speichern: async () => {}, abrufen: fetch });
    await dienst.laden('a');
    expect(fetch).toHaveBeenLastCalledWith('a', first.revision, undefined);
    expect(dienst.snapshot()).toMatchObject({ stand: first, status: 'aktuell' });
    fetch.mockResolvedValueOnce({ ...second, format: 99 });
    await dienst.laden('a');
    expect(dienst.snapshot()).toMatchObject({ stand: first, status: 'fehler' });
  });
  it('ignoriert verspätete Antworten des vorherigen Kontos', async () => {
    let finish!: (v: unknown) => void;
    const fetch = vi.fn(async (konto: string) => konto === 'a' ? new Promise((resolve) => { finish = resolve; }) : second);
    const save = vi.fn(async (_s: GlobalMusterStand) => {});
    const dienst = globalerMusterCache({ lesen: async () => first, speichern: save, abrufen: fetch });
    const pending = dienst.laden('a');
    await vi.waitFor(() => expect(finish).toBeDefined());
    await dienst.laden('b'); finish(first); await pending;
    expect(dienst.snapshot().stand).toEqual(second);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(second);
  });
  it('meldet einen fehlgeschlagenen Offline-Cache statt die Online-Erkennung zu verlieren', async () => {
    const dienst = globalerMusterCache({ lesen: async () => undefined, speichern: async () => { throw new Error('quota'); }, abrufen: async () => first });
    await dienst.laden('a');
    expect(dienst.snapshot()).toMatchObject({ stand: first, status: 'nur-online', laedt: false });
  });
});

describe('Geteilte Würfelmerkmale im Bild', () => {
  const bild = (wert: number, drehung = 0, farbe: [number, number, number] = [180, 30, 38], boden: [number, number, number] = [34, 92, 58]) => {
    const original = szene({ seed: 3, boden, wuerfel: [{ x: 150, y: 120, r: 43, farbe, wert, drehung }] });
    const lage = auswerten(original, szene({ seed: 3, boden }), STANDARD).wuerfel[0]!;
    return { original, lage };
  };
  it('verlangt eine Silhouette und ignoriert Pixel außerhalb des Würfels', () => {
    const { original, lage } = bild(3);
    const m = globalesMerkmal(original, lage, 'w20');
    expect(m).toHaveLength(256);
    expect(globalesMerkmal(original, { ...lage, silhouette: undefined }, 'w20')).toBeNull();
    const changed = { ...original, daten: new Uint8ClampedArray(original.daten) };
    const r = lage.rahmen, s = lage.silhouette!;
    for (let y = 0; y < original.hoehe; y++) for (let x = 0; x < original.breite; x++) {
      const sx = Math.floor((x / original.breite - r.x) / r.b * s.breite), sy = Math.floor((y / original.hoehe - r.y) / r.h * s.hoehe);
      if (sx >= 0 && sy >= 0 && sx < s.breite && sy < s.hoehe && s.daten[sy * s.breite + sx] === 1) continue;
      changed.daten.fill(0, (y * original.breite + x) * 4, (y * original.breite + x) * 4 + 3);
    }
    expect(globalesMerkmal(changed, lage, 'w20')).toEqual(m);
  });
  it('liest einen gedrehten Würfel aus gemeinsamen Mustern ohne persönlichen Satz', () => {
    const muster = [3, 7].map((wert) => { const { original, lage } = bild(wert); return { ...template, wert, merkmal: globalesMerkmal(original, lage, 'w20')! }; });
    expect(muster.every((m) => m.merkmal !== null)).toBe(true);
    const q = bild(3, Math.PI / 2, [35, 40, 170], [120, 98, 70]);
    const result = globalerWert(globaleDrehungen(q.original, q.lage, 'w20'), muster, 'w20');
    expect(result?.wert).toBe(3);
  });
});
