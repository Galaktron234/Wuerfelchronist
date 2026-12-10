import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Abenteuer, Begegnung, dnd2024, kampfAbschliessen, kampfAendern, LibraryEntry, schadenAnwenden, Szene, type Sitzung } from '@wuerfelchronist/shared';
import { saveData, updateData, type Doc } from '../src/lib/docs';
import { gegnerAusBegegnung, heldenKaempfer, kampfStarten, sitzungBeenden, sitzungStarten } from '../src/lib/kampf';
import { activateAccountStore, LocalStore, store } from '../src/lib/store';

beforeEach(async () => { await activateAccountStore(`test-${crypto.randomUUID()}`); });
afterEach(async () => { await store.delete(); });

async function setup(db: LocalStore = store): Promise<Doc<Abenteuer>> {
  const held = { ...dnd2024.neuerDndHeld('Mira'), tpMax: 30 };
  await db.saveDoc({ type: 'held', id: 'held:mira', parentId: null, system: 'dnd2024', deleted: false, data: { held } });
  const data = Abenteuer.parse({ name: 'Test', system: 'dnd2024', heldIds: ['held:mira'] });
  await db.saveDoc({ type: 'abenteuer', id: 'abenteuer:test', parentId: null, system: 'dnd2024', deleted: false, data });
  return { id: 'abenteuer:test', data, doc: (await db.docs.get('abenteuer:test'))! };
}

const sitzung = async (id: string, db: LocalStore = store) => (await db.docs.get(id))!.data as unknown as Sitzung;

describe('Kampf- und Sitzungszustand', () => {
  it('ignoriert irrtümlich verknüpfte Helden eines fremden Regelsystems', async () => {
    const abenteuer = await setup();
    await store.saveDoc({ type: 'held', id: 'held:fremd', parentId: null, system: 'dsa5', deleted: false, data: { held: { name: 'Fremder Held' } } });
    expect((await heldenKaempfer({ ...abenteuer.data, heldIds: [...abenteuer.data.heldIds, 'held:fremd'] })).map((h) => h.name)).toEqual(['Mira']);
  });

  it('übernimmt Verwundungen und Zustände in weitere Kämpfe und Spielabende', async () => {
    const abenteuer = await setup();
    const id = await sitzungStarten(abenteuer, null);
    await kampfStarten(id, await heldenKaempfer(abenteuer.data), 'begegnung:1', 'Erster Kampf');
    await updateData<Sitzung>(id, (s) => kampfAendern(s, (k) => ({ ...k, kaempfer: k.kaempfer.map((h) => ({ ...schadenAnwenden(h, 'dnd2024', 13).kaempfer, zustaende: [{ name: 'vergiftet' }] })) })));
    await updateData<Sitzung>(id, (s) => kampfAbschliessen(s, '2026-12-09T20:00:00Z'));
    expect((await sitzung(id)).kampfChronik[0]!.kampf.kaempfer[0]!.lp).toBe(17);
    await kampfStarten(id, await heldenKaempfer(abenteuer.data), 'begegnung:2', 'Zweiter Kampf');
    expect((await sitzung(id)).kampf!.kaempfer[0]).toMatchObject({ lp: 17, zustaende: [{ name: 'vergiftet' }] });
    await updateData<Sitzung>(id, (s) => kampfAbschliessen(s, '2026-12-09T21:00:00Z'));
    await sitzungBeenden(id);
    const folge = await sitzungStarten(abenteuer, null);
    await kampfStarten(folge, await heldenKaempfer(abenteuer.data), null, 'Nächster Abend');
    expect((await sitzung(folge)).kampf!.kaempfer[0]).toMatchObject({ lp: 17, zustaende: [{ name: 'vergiftet' }] });
  });

  it('pausiert einen laufenden Kampf über das Sitzungsende und verhindert dessen Überschreiben', async () => {
    const abenteuer = await setup();
    await saveData('szene', 'szene:1', abenteuer.id, 'dnd2024', Szene.parse({ titel: 'Eingang' }));
    await saveData('szene', 'szene:2', abenteuer.id, 'dnd2024', Szene.parse({ titel: 'Bossraum' }));
    const id = await sitzungStarten(abenteuer, 'szene:1');
    await kampfStarten(id, await heldenKaempfer(abenteuer.data), 'begegnung:1', 'Kampf');
    await updateData<Sitzung>(id, (s) => ({ ...kampfAendern(s, (k) => ({ ...k, phase: 'laufend', runde: 4, kaempfer: k.kaempfer.map((h) => ({ ...h, lp: 12 })) })), aktuelleSzeneId: 'szene:2', besuchteSzenen: ['szene:1', 'szene:2'] }));
    const original = (await sitzung(id)).kampf;
    expect(await kampfStarten(id, [], 'begegnung:2', 'Ungewollter Ersatz')).toBe(false);
    expect((await sitzung(id)).kampf).toEqual(original);
    await sitzungBeenden(id);
    const folge = await sitzungStarten(abenteuer, 'szene:1');
    expect((await sitzung(folge)).kampf).toEqual(original);
    expect(await sitzung(folge)).toMatchObject({ aktuelleSzeneId: 'szene:2', besuchteSzenen: ['szene:2'] });
    expect((await sitzung(id)).kampf).toEqual(original);
  });

  it('setzt bei einer inzwischen entfernten Kampfszene die verfügbare Anfangsszene', async () => {
    const abenteuer = await setup();
    await saveData('szene', 'szene:1', abenteuer.id, 'dnd2024', Szene.parse({ titel: 'Eingang' }));
    const id = await sitzungStarten(abenteuer, 'szene:entfernt');
    await kampfStarten(id, await heldenKaempfer(abenteuer.data), null, 'Kampf');
    await sitzungBeenden(id);
    const folge = await sitzungStarten(abenteuer, 'szene:1');
    expect((await sitzung(folge)).aktuelleSzeneId).toBe('szene:1');
    expect((await sitzung(folge)).kampf).not.toBeNull();
  });

  it('liest und schreibt den erfassten Kontostore über sämtliche asynchronen Kampfschritte', async () => {
    const db = new LocalStore(`kampf-konto-${crypto.randomUUID()}`, 'konto-a');
    try {
      const abenteuer = await setup(db);
      const entry = LibraryEntry.parse({ id: 'dnd2024:eigen:goblin', system: 'dnd2024', kind: 'kreatur', name: 'Goblin', origin: 'manuell', updatedAt: new Date().toISOString(), data: { hp: 7, ac: 15, abilities: { dex: 14 } } });
      await db.saveLibrary(entry);
      const begegnung = Begegnung.parse({ name: 'Hinterhalt', gegner: [{ libraryId: entry.id, name: entry.name, anzahl: 2 }] });
      const id = await sitzungStarten(abenteuer, null, db);
      const kaempfer = [...await heldenKaempfer(abenteuer.data, db), ...await gegnerAusBegegnung(begegnung, db)];
      expect(kaempfer.map((k) => k.name)).toEqual(['Mira', 'Goblin 1', 'Goblin 2']);
      expect(await kampfStarten(id, kaempfer, null, 'Kampf', db)).toBe(true);
      await sitzungBeenden(id, db);
      expect((await sitzung(id, db)).ende).not.toBeNull();
      expect((await sitzung(id, db)).kampf!.kaempfer).toHaveLength(3);
      expect(await store.docs.count()).toBe(0);
    } finally {
      await db.delete();
    }
  });

  it('legt bei gleichzeitigen Starts nur eine offene Sitzung an', async () => {
    const abenteuer = await setup();
    const [a, b] = await Promise.all([sitzungStarten(abenteuer, null), sitzungStarten(abenteuer, null)]);
    expect(a).toBe(b);
    expect(await store.docs.where('type').equals('sitzung').count()).toBe(1);
  });
});
