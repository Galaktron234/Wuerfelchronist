import { describe, expect, it } from 'vitest';
import { abenteuerImportPlanen, abenteuerRules, abenteuerSammeln, Abenteuer, austauschDateiname, Austausch, backupImportPlanen, bibliothekSammeln, checkAll, Szene, type ExportDoc, type LibraryEntry } from '../src';

const docs: ExportDoc[] = [
  { id: 'kampagne:1', type: 'kampagne', system: 'dsa5', parentId: null, data: { name: 'Hexerpfade', system: 'dsa5' } },
  { id: 'abenteuer:1', type: 'abenteuer', system: 'dsa5', parentId: 'kampagne:1', data: { name: 'Die Prüfung', heldIds: ['held:1'] } },
  { id: 'szene:1', type: 'szene', system: 'dsa5', parentId: 'abenteuer:1', data: { titel: 'Lager', ausgaenge: ['szene:2'], beteiligte: [{ art: 'nsc', ref: 'nsc:1', name: 'Bogdan' }] } },
  { id: 'szene:2', type: 'szene', system: 'dsa5', parentId: 'abenteuer:1', data: { titel: 'Rotfurt', ausgaenge: [] } },
  { id: 'nsc:1', type: 'nsc', system: 'dsa5', parentId: 'abenteuer:1', data: { name: 'Bogdan' } },
  { id: 'begegnung:1', type: 'begegnung', system: 'dsa5', parentId: 'abenteuer:1', data: { name: 'Überfall', szeneId: 'szene:1', gegner: [{ libraryId: 'dsa5:werteblock:raeuber', name: 'Räuber', anzahl: 2 }] } },
  { id: 'held:1', type: 'held', system: 'dsa5', parentId: null, data: { held: { name: 'TEst' } } },
  { id: 'abenteuer:2', type: 'abenteuer', system: 'dsa5', parentId: 'kampagne:1', data: { name: 'Anderes' } },
  { id: 'szene:9', type: 'szene', system: 'dsa5', parentId: 'abenteuer:2', data: { titel: 'Fremd' } },
];

const datei = (d: ExportDoc[]): Austausch => Austausch.parse({ format: 'wuerfelchronist', version: 1, art: 'abenteuer', titel: 'Die Prüfung', exportiertAm: '2026-12-09T12:00:00Z', docs: d });

describe('Abenteuer exportieren und importieren', () => {
  it('behält feldbezogene SL-Entscheide nach Import als Kopie wirksam', () => {
    const original = Abenteuer.parse({ name: 'Test', system: 'dsa5', entscheide: [{ ruleId: 'abenteuer.szeneOhneAusgang', targetId: 'abenteuer:1', path: 'szene.szene:1', reason: 'Absicht: szene:1', author: 'SL', decidedAt: '2026-12-09' }] });
    const a = datei([{ id: 'abenteuer:1', type: 'abenteuer', system: 'dsa5', parentId: null, data: original }, { id: 'szene:1', type: 'szene', system: 'dsa5', parentId: 'abenteuer:1', data: Szene.parse({ titel: 'Ende' }) }]);
    const plan = abenteuerImportPlanen(a, new Set(), (type) => `${type}:neu`);
    const ad = plan.docs.find((d) => d.type === 'abenteuer')!;
    const sd = plan.docs.find((d) => d.type === 'szene')!;
    const abenteuer = Abenteuer.parse(ad.data);
    const check = checkAll({ abenteuer, szenen: [{ id: sd.id, data: Szene.parse(sd.data) }], nscs: [], quests: [], begegnungen: [] }, ad.id, abenteuerRules, { data: { bibliothek: new Map() } }, abenteuer.entscheide);
    expect(check.open).toEqual([]);
    expect(abenteuer.entscheide[0]!.reason).toBe('Absicht: szene:1');
  });
  it('sammelt Abenteuer, Kinder, Kampagne und Helden, aber keine fremden Abenteuer', () => {
    const ids = abenteuerSammeln(docs, 'abenteuer:1').map((d) => d.id).sort();
    expect(ids).toEqual(['abenteuer:1', 'begegnung:1', 'held:1', 'kampagne:1', 'nsc:1', 'szene:1', 'szene:2']);
  });

  it('Import als Kopie: neue IDs, Verweise umgeschrieben, vorhandene Helden bleiben', () => {
    let n = 0;
    const plan = abenteuerImportPlanen(datei(abenteuerSammeln(docs, 'abenteuer:1')), new Set(['held:1']), (t) => `${t}:neu${++n}`);
    expect(plan.uebersprungen).toBe(1);
    expect(plan.docs.some((d) => d.type === 'held')).toBe(false);
    const nach = new Map(plan.docs.map((d) => [d.data.titel ?? d.data.name, d]));
    const lager = nach.get('Lager')!;
    const rotfurt = nach.get('Rotfurt')!;
    const bogdan = plan.docs.find((d) => d.type === 'nsc')!;
    const abenteuer = plan.docs.find((d) => d.type === 'abenteuer')!;
    expect(lager.id).not.toBe('szene:1');
    expect(lager.parentId).toBe(abenteuer.id);
    expect(lager.data.ausgaenge).toEqual([rotfurt.id]);
    expect((lager.data.beteiligte as { ref: string }[])[0]!.ref).toBe(bogdan.id);
    expect(abenteuer.parentId).toBe(plan.docs.find((d) => d.type === 'kampagne')!.id);
    expect(abenteuer.data.heldIds).toEqual(['held:1']);
    expect(plan.abenteuerId).toBe(abenteuer.id);
    // Bibliotheksverweise bleiben unverändert
    expect(nach.get('Überfall')!.data.gegner).toEqual([{ libraryId: 'dsa5:werteblock:raeuber', name: 'Räuber', anzahl: 2 }]);
  });

  it('Import in eine vorhandene Kampagne', () => {
    let n = 0;
    const plan = abenteuerImportPlanen(datei(abenteuerSammeln(docs, 'abenteuer:1')), new Set(), (t) => `${t}:neu${++n}`, 'kampagne:ziel');
    expect(plan.docs.some((d) => d.type === 'kampagne')).toBe(false);
    expect(plan.docs.find((d) => d.type === 'abenteuer')!.parentId).toBe('kampagne:ziel');
  });

  it('Backup: vorhandene nur mit Überschreiben', () => {
    const a = { ...datei(docs), art: 'backup' as const };
    expect(backupImportPlanen(a, new Set(['szene:1', 'nsc:1']), false).docs).toHaveLength(docs.length - 2);
    expect(backupImportPlanen(a, new Set(['szene:1', 'nsc:1']), true).docs).toHaveLength(docs.length);
  });

  it('nimmt nur eigene, verwendete Bibliothekseinträge mit', () => {
    const eintrag = (id: string, origin: LibraryEntry['origin']): LibraryEntry => ({ id, system: 'dsa5', kind: 'kreatur', name: id, origin, tags: [], data: {}, rulings: [], updatedAt: '' });
    const lib = [eintrag('dsa5:werteblock:raeuber', 'werteblock'), eintrag('dsa5:werteblock:ungenutzt', 'werteblock'), eintrag('dsa5:optolith:TAL_8', 'regeldaten')];
    expect(bibliothekSammeln(docs, lib).map((e) => e.id)).toEqual(['dsa5:werteblock:raeuber']);
  });

  it('lehnt fremde Dateien ab und baut lesbare Dateinamen', () => {
    expect(Austausch.safeParse({ format: 'foundry', docs: [] }).success).toBe(false);
    expect(austauschDateiname('Abend 1: Die Prüfung über Gareth')).toBe('abend-1-die-prufung-uber-gareth.wuerfelchronist.json');
  });
});
