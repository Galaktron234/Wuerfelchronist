import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Abenteuer, Begegnung, dnd2024, dsa5, kampfAbschliessen, kampfAendern, LibraryEntry, schadenAnwenden, Szene, type Sitzung } from '@wuerfelchronist/shared';
import { saveData, updateData, type Doc } from '../src/lib/docs';
import { gegnerAusBegegnung, heldenKaempfer, kampfStarten, sitzungBeenden, sitzungStarten, trefferAnwenden } from '../src/lib/kampf';
import { activateAccountStore, LocalStore, store } from '../src/lib/store';

beforeEach(async () => { await activateAccountStore(`test-${crypto.randomUUID()}`); });
afterEach(async () => { vi.restoreAllMocks(); await store.delete(); });

async function setup(db: LocalStore = store): Promise<Doc<Abenteuer>> {
  const held = { ...dnd2024.neuerDndHeld('Mira'), tpMax: 30 };
  await db.saveDoc({ type: 'held', id: 'held:mira', parentId: null, system: 'dnd2024', deleted: false, data: { held } });
  const data = Abenteuer.parse({ name: 'Test', system: 'dnd2024', heldIds: ['held:mira'] });
  await db.saveDoc({ type: 'abenteuer', id: 'abenteuer:test', parentId: null, system: 'dnd2024', deleted: false, data });
  return { id: 'abenteuer:test', data, doc: (await db.docs.get('abenteuer:test'))! };
}

const sitzung = async (id: string, db: LocalStore = store) => (await db.docs.get(id))!.data as unknown as Sitzung;

describe('Kampf- und Sitzungszustand', () => {
  it('hält zwei abgeleitete Gegner getrennt und startet nie mit erfundenen LeP oder INI', async () => {
    const vorlage = dsa5.parseDsa5Werteblock('Schatten\nMU (UK) KK (UK+1) LeP (UK) INI (UK)').value;
    const entry = LibraryEntry.parse({ id: 'dsa5:wiki:a', system: 'dsa5', kind: 'kreatur', name: 'Schatten', origin: 'regeldaten', updatedAt: new Date().toISOString(), data: vorlage });
    await store.saveLibrary(entry);
    const g = { libraryId: entry.id, name: entry.name, anzahl: 1 };
    const plan = Begegnung.parse({ name: 'Nebel', gegner: [g] });
    await expect(gegnerAusBegegnung(plan)).rejects.toThrow('UK');
    plan.gegner[0]!.werte = dsa5.leereKreatur();
    await expect(gegnerAusBegegnung(plan)).rejects.toThrow('LeP, INI');
    const vorbereitet = Begegnung.parse({ name: 'Nebel', gegner: [14, 23].map(n => ({
      ...g, werte: dsa5.mitUrsprung(vorlage, { ...dsa5.leereKreatur(), lep: n, ini: '11+1W6' }),
    })) });
    expect((await gegnerAusBegegnung(vorbereitet)).map(k => [k.lp, k.iniBasis])).toEqual([[14, 11], [23, 11]]);
    expect((await store.library.get(entry.id))?.entry.data.lep).toBeNull();
  });

  it('berechnet Treffer mit aktuellen Ressourcen und speichert genau das Ergebnis im Log', async () => {
    const abenteuer = await setup();
    const id = await sitzungStarten(abenteuer, null);
    const [held] = await heldenKaempfer(abenteuer.data);
    await kampfStarten(id, [held!], null, 'Kampf');
    await updateData<Sitzung>(id, (s) => kampfAendern(s, (k) => ({ ...k, kaempfer: k.kaempfer.map((h) => ({ ...h, lp: 10, rs: 3, ini: 17, zustaende: [{ name: 'vergiftet' }] })) })));
    const ergebnis = await trefferAnwenden(id, held!.id, 'dsa5', 5);
    const stand = await sitzung(id);
    expect(ergebnis).toEqual({ abzug: 2, rs: 3 });
    expect(stand.kampf!.kaempfer[0]).toMatchObject({ lp: 8, rs: 3, ini: 17, zustaende: [{ name: 'vergiftet' }] });
    expect(stand.heldenZustaende[0]!.lp).toBe(8);
    expect(stand.ereignisse.at(-1)).toMatchObject({ art: 'schaden', text: 'Mira: 5 TP → 2 SP' });
  });

  it('rollt einen fehlgeschlagenen Treffer einschließlich Log zurück und lehnt beendete Sitzungen ab', async () => {
    const abenteuer = await setup();
    const id = await sitzungStarten(abenteuer, null);
    const [held] = await heldenKaempfer(abenteuer.data);
    await kampfStarten(id, [held!], null, 'Kampf');
    const vorher = await sitzung(id);
    const put = vi.spyOn(store.docs, 'put').mockRejectedValueOnce(new Error('Speicher voll'));
    await expect(trefferAnwenden(id, held!.id, 'dnd2024', 5)).rejects.toThrow('Speicher voll');
    expect(await sitzung(id)).toEqual(vorher);
    put.mockRestore();
    await sitzungBeenden(id);
    await expect(trefferAnwenden(id, held!.id, 'dnd2024', 5)).rejects.toThrow('laufenden Spielabend');
    expect((await sitzung(id)).kampf!.kaempfer[0]!.lp).toBe(30);
    expect((await sitzung(id)).ereignisse.some((e) => e.art === 'schaden')).toBe(false);
  });

  it('wendet gleichzeitige Treffer ohne verlorene Ressourcen oder Logeinträge an', async () => {
    const abenteuer = await setup();
    const id = await sitzungStarten(abenteuer, null);
    const [held] = await heldenKaempfer(abenteuer.data);
    await kampfStarten(id, [held!], null, 'Kampf');
    await Promise.all([trefferAnwenden(id, held!.id, 'dnd2024', 5), trefferAnwenden(id, held!.id, 'dnd2024', 7)]);
    const stand = await sitzung(id);
    expect(stand.kampf!.kaempfer[0]!.lp).toBe(18);
    expect(stand.heldenZustaende[0]!.lp).toBe(18);
    expect(stand.ereignisse.filter((e) => e.art === 'schaden').map((e) => e.text)).toEqual(['Mira: 5', 'Mira: 7']);
  });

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
      const entry = LibraryEntry.parse({ id: 'dnd2024:eigen:goblin', system: 'dnd2024', kind: 'kreatur', name: 'Goblin', origin: 'manuell', updatedAt: new Date().toISOString(), data: { ...dnd2024.parseDndStatblock('Goblin').value, hp: 7, ac: 15, abilities: { str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 10 } } });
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
