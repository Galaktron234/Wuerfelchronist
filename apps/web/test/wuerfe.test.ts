import { Abenteuer, Sitzung } from '@wuerfelchronist/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocalStore } from '../src/lib/store';
import { bestaetigeWurf, leseBestaetigteWuerfe, verwerfeWurf, verwendeWurf, type WurfBestaetigung } from '../src/lib/wuerfel/wuerfe';

const opened: LocalStore[] = [];
function fresh() {
  const db = new LocalStore(`wuerfe-${crypto.randomUUID()}`);
  opened.push(db);
  return db;
}
afterEach(async () => { vi.restoreAllMocks(); for (const db of opened.splice(0)) await db.delete(); });

async function session(db: LocalStore, id = 'sitzung:1') {
  await db.saveDoc({ id, type: 'sitzung', parentId: 'abenteuer:1', system: 'dsa5', deleted: false,
    data: Sitzung.parse({ start: new Date().toISOString() }) });
}
const input = (overrides: Partial<WurfBestaetigung> = {}): WurfBestaetigung => ({
  id: 'camera-roll:1', zeit: '2026-12-09T15:00:00.000Z', sitzungId: 'sitzung:1', spieler: 'Mira', heldId: null,
  wuerfel: [{ art: 'w20', wert: 3 }, { art: 'w20', wert: 17 }, { art: 'w20', wert: 9 }], ...overrides,
});

describe('Bestätigte Kamerawürfe', () => {
  it('speichert bestätigte Reihenfolge und Log gemeinsam; wiederholte Bestätigung ist idempotent', async () => {
    const db = fresh(); await session(db);
    const result = await bestaetigeWurf(db, input());
    expect(result.wuerfel.map((w) => w.wert)).toEqual([3, 17, 9]);
    expect(result.verwendet).toBe(false);
    expect(await bestaetigeWurf(db, input())).toEqual(result);
    expect(await leseBestaetigteWuerfe(db)).toHaveLength(1);
    const events = (await db.docs.get('sitzung:1'))!.data.ereignisse as { art: string; text: string }[];
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ art: 'wurf' });
    expect(events[0]!.text).toContain('Mira');
    await expect(bestaetigeWurf(db, input({ spieler: 'Jemand anders' }))).rejects.toThrow('anderen Angaben');
  });

  it.each(([
    [{ art: 'w20', wert: 0 }], [{ art: 'w20', wert: 21 }], [{ art: 'w6', wert: 2.5 }],
    [{ art: 'w100', wert: 0 }], [{ art: 'w100', wert: 101 }], [{ art: 'w10z', wert: 90 }], [],
  ] as WurfBestaetigung['wuerfel'][]).map((wuerfel) => ({ wuerfel })))('bestätigt keine ungültigen oder ungepaarten Würfel: $wuerfel', async ({ wuerfel }) => {
    const db = fresh(); await session(db);
    await expect(bestaetigeWurf(db, input({ wuerfel }))).rejects.toThrow();
    expect(await leseBestaetigteWuerfe(db)).toEqual([]);
    expect((await db.docs.get('sitzung:1'))!.data.ereignisse).toEqual([]);
  });

  it('verhindert doppelte Übernahme durch zwei Ansichten oder Doppelklick', async () => {
    const db = fresh(); await session(db); await bestaetigeWurf(db, input());
    const results = await Promise.allSettled([
      verwendeWurf(db, 'camera-roll:1', 'sitzung:1', 'Sinnesschärfe'),
      verwendeWurf(db, 'camera-roll:1', 'sitzung:1', 'Sinnesschärfe'),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect((await leseBestaetigteWuerfe(db))[0]).toMatchObject({ verwendet: true, verwendung: 'Sinnesschärfe' });
    expect((await db.docs.get('sitzung:1'))!.data.ereignisse).toHaveLength(2);
  });

  it('bindet vorher ungebundene Würfe bewusst an einen laufenden Spielabend', async () => {
    const db = fresh(); await session(db);
    await bestaetigeWurf(db, input({ sitzungId: null, wuerfel: [{ art: 'w100', wert: 100 }] }));
    expect((await db.docs.get('sitzung:1'))!.data.ereignisse).toEqual([]);
    expect(await verwendeWurf(db, 'camera-roll:1', 'sitzung:1', 'Zufallstabelle')).toMatchObject({ sitzungId: 'sitzung:1', verwendet: true });
    expect((await db.docs.get('sitzung:1'))!.data.ereignisse).toHaveLength(1);
  });

  it('bindet vor dem Spielabend bestätigte Würfe an ihr Abenteuer', async () => {
    const db = fresh();
    for (const id of ['abenteuer:1', 'abenteuer:2']) {
      await db.saveDoc({ id, type: 'abenteuer', parentId: null, system: 'dsa5', deleted: false, data: Abenteuer.parse({ name: id, system: 'dsa5' }) });
    }
    await session(db);
    await db.saveDoc({ id: 'sitzung:2', type: 'sitzung', parentId: 'abenteuer:2', system: 'dsa5', deleted: false, data: Sitzung.parse({ start: new Date().toISOString() }) });
    await bestaetigeWurf(db, input({ sitzungId: null, abenteuerId: 'abenteuer:1' }));
    await expect(verwendeWurf(db, 'camera-roll:1', 'sitzung:2', 'Probe')).rejects.toThrow('anderen Abenteuer');
    expect(await verwendeWurf(db, 'camera-roll:1', 'sitzung:1', 'Probe')).toMatchObject({ verwendet: true, abenteuerId: 'abenteuer:1' });
  });

  it('verwendet keine Würfe aus anderen, beendeten oder gelöschten Spielabenden', async () => {
    const db = fresh(); await session(db); await session(db, 'sitzung:2');
    await bestaetigeWurf(db, input());
    await expect(verwendeWurf(db, 'camera-roll:1', 'sitzung:2', 'Probe')).rejects.toThrow('anderen Spielabend');
    await db.updateDoc('sitzung:1', (d) => ({ ...d, ende: new Date().toISOString() }));
    await expect(verwendeWurf(db, 'camera-roll:1', 'sitzung:1', 'Probe')).rejects.toThrow('nicht mehr');
    await expect(bestaetigeWurf(db, input({ id: 'new-roll' }))).rejects.toThrow('nicht mehr');
    expect((await leseBestaetigteWuerfe(db))[0]!.verwendet).toBe(false);
    await verwerfeWurf(db, 'camera-roll:1');
    expect((await leseBestaetigteWuerfe(db))[0]).toMatchObject({ verwendet: true, verwendung: 'verworfen' });
  });

  it('rollt auch den Logbucheintrag zurück, wenn das Speichern der Warteschlange fehlschlägt', async () => {
    const db = fresh(); await session(db);
    vi.spyOn(db, 'setMeta').mockRejectedValueOnce(new Error('Speicher voll'));
    await expect(bestaetigeWurf(db, input())).rejects.toThrow('Speicher voll');
    expect((await db.docs.get('sitzung:1'))!.data.ereignisse).toEqual([]);
    expect(await leseBestaetigteWuerfe(db)).toEqual([]);
  });

  it('hält die Warteschlange getrennt nach Konto und prüft gelöschte Helden', async () => {
    const a = fresh(), b = fresh(); await session(a); await session(b);
    await bestaetigeWurf(a, input());
    expect(await leseBestaetigteWuerfe(b)).toEqual([]);
    await expect(verwendeWurf(b, 'camera-roll:1', 'sitzung:1', 'Probe')).rejects.toThrow();
    await expect(bestaetigeWurf(a, input({ id: 'new-roll', heldId: 'held:fehlt' }))).rejects.toThrow('Held');
    expect(await leseBestaetigteWuerfe(a)).toHaveLength(1);
  });
});
