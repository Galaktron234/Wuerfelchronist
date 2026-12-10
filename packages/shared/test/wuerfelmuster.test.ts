import { describe, expect, it } from 'vitest';
import { GLOBAL_JE_SEITE, GLOBAL_MUSTER_FORMAT, MERKMAL_LAENGE, globalerWert, pruefeGlobalMuster, pruefeGlobalStand, quantisiereWuerfelMerkmal, type GlobalMuster } from '../src/model/wuerfelmuster';

const muster = (wert = 1, art: GlobalMuster['art'] = 'w6', block = 1): GlobalMuster => ({
  format: GLOBAL_MUSTER_FORMAT, art, wert, merkmal: Array.from({ length: MERKMAL_LAENGE }, (_, i) => Math.floor(i / block) % 2 ? 16 : -16),
});
const stand = (m: GlobalMuster[]) => ({ format: GLOBAL_MUSTER_FORMAT, revision: 'a'.repeat(64), muster: m });

describe('Globale Würfelmerkmale', () => {
  it('akzeptiert ausschließlich Art, gültigen Wert und das feste quantisierte Format', () => {
    expect(pruefeGlobalMuster(muster())).toEqual(muster());
    expect(pruefeGlobalMuster(muster(0, 'w10z'))).not.toBeNull();
    expect(pruefeGlobalMuster(muster(90, 'w10z'))).not.toBeNull();
    for (const raw of [muster(0), muster(7), muster(1, 'w10z'), muster(100, 'w10z'), { ...muster(), art: 'w100' },
      { ...muster(), format: 2 }, { ...muster(), spieler: 'Mira' }, { ...muster(), bild: 'data:image/jpeg;base64,abc' },
      { ...muster(), merkmal: [1, 2] }, { ...muster(), merkmal: Array(256).fill(0) },
      { ...muster(), merkmal: [NaN, ...muster().merkmal.slice(1)] }, { ...muster(), merkmal: [128, ...muster().merkmal.slice(1)] }]) {
      expect(pruefeGlobalMuster(raw)).toBeNull();
    }
  });
  it('lässt nur vollständige, begrenzte Snapshots ohne doppelte oder widersprüchliche Merkmale zu', () => {
    expect(pruefeGlobalStand(stand([muster(1), muster(2, 'w6', 2)]))).not.toBeNull();
    expect(pruefeGlobalStand(stand([muster(), muster()]))).toBeNull();
    expect(pruefeGlobalStand(stand([muster(), muster(2)]))).toBeNull();
    expect(pruefeGlobalStand(stand(Array.from({ length: GLOBAL_JE_SEITE + 1 }, (_, i) => muster(1, 'w6', 2 ** i))))).toBeNull();
    expect(pruefeGlobalStand({ ...stand([]), revision: 'x' })).toBeNull();
  });
  it('poolt und quantisiert ohne Rohbild oder Helligkeitsniveau', () => {
    const data = Float32Array.from({ length: 1024 }, (_, i) => Math.floor(i / 2) % 2 ? 2 : -2);
    expect(quantisiereWuerfelMerkmal(data)).toHaveLength(256);
    expect(quantisiereWuerfelMerkmal(data.map((x) => x * 2 + 5))).toEqual(quantisiereWuerfelMerkmal(data));
    expect(quantisiereWuerfelMerkmal(new Float32Array(1024))).toBeNull();
  });
  it('schlägt nur bei mehreren unterscheidbaren Werten derselben Art vor', () => {
    const a = muster(2), b = muster(4, 'w6', 2);
    expect(globalerWert([a.merkmal], [a, b], 'w6')).toEqual({ wert: 2, guete: 1 });
    expect(globalerWert([a.merkmal], [a, { ...b, art: 'w8' }], 'w6')).toBeNull();
    expect(globalerWert([a.merkmal], [a, { ...a, wert: 4 }], 'w6')).toBeNull();
    expect(globalerWert([[1]], [a, b], 'w6')).toBeNull();
    expect(globalerWert([a.merkmal], [b], 'w6')).toBeNull();
  });
});
