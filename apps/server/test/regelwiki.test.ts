import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { dsa5, normalizeLibraryEntry } from '@wuerfelchronist/shared';
import { updateRules } from '../scripts/update-rules';
import { openDatabase } from '../src/db/database';
import { getEntry, searchLibrary, upsertEntry } from '../src/library';
import { bestiary, readPage, wikiEntries } from '../src/regelwiki';
import { applyRulesets } from '../src/rules-import';

const base = 'https://dsa.ulisses-regelwiki.de/';
const link = (href: string, title: string) => `<a class="ulSubMenu" href="${href}" title="${title}">${title}</a>`;
const menu = '<nav>' + link('k.html', 'Kulturschaffende') + link('t.html', 'Tiere') + '</nav>';
const person = '<div id="main"><h2>Botin</h2><p>MU 12 KL 11 IN 9 CH 12<br>FF 10 GE 12 KO 10 KK 11</p><p>LeP 19 INI 11+1W6 AW7 SK –1 ZK 0 GS 9</p><p>RS/BE: 2/1</p><p>Erfahren:</p><p>MU 15 statt 12, LeP 32 statt 19</p></div>';
const animal = `<div id="main"><h1>Moorfuchs</h1><table>
  <tr><td>MU 11</td><td>KL 9 (t)</td></tr>
  <tr><td>LeP 18</td><td>INI 9+1W6</td></tr>
  <tr><td>Biss:</td>
  <td>AT 10</td><td>TP 1W6</td></tr></table>
  <p>Publikation(en):<br>Musterband, Seite 42</p><script>LeP 99</script></div>`;
const rows = () => [
  ...wikiEntries(base + 'k.html', 'Botin', 'Kulturschaffende', readPage(person, base).lines),
  ...wikiEntries(base + 't.html', 'Moorfuchs', 'Tiere', readPage(animal, base).lines),
];

describe('Regel-Wiki', () => {
  it('folgt nur Wiki-Menülinks, berücksichtigt base, dedupliziert Zyklen und trennt NSCs von Kreaturen', async () => {
    const pages = new Map([
      [base + 'bestiarium.html', menu + link('https://example.org/a.html', 'Externe Seite') + link('k.html#zweite', 'Kopie')],
      [base + 'k.html', link('gruppe/b.html', 'Botin')],
      [base + 'gruppe/b.html', person],
      [base + 't.html', link('gruppe/t.html', 'Füchse')],
      [base + 'gruppe/t.html', '<base href="/">' + link('fuchs.html', 'Moorfuchs') + link('t.html', 'Zurück')],
      [base + 'fuchs.html', animal + '<a href="x.html">Andere Seite</a>'],
    ]);
    const load = vi.fn(async (url: string) => pages.get(url) ?? null);
    const entries = await bestiary(load, () => {});
    expect(load).toHaveBeenCalledTimes(pages.size);
    expect(entries[0]).toMatchObject({ kind: 'nsc', data: { lep: 19, sk: -1, aw: 7, rs: 2, be: 1, eigenschaften: { MU: 12 } } });
    expect(entries[1]).toMatchObject({ kind: 'kreatur', data: { lep: 18, angriffe: [{ name: 'Biss', at: 10 }] }, source: { title: 'Musterband', page: '42' } });
    expect(entries[1]!.data.notizen).not.toContain('99');
  });

  it('löst parallele Erfahrungsstufen auf und erhält die Reichweite', () => {
    const entries = wikiEntries(base + 'a.html', 'Bote', 'Kulturschaffende', [
      'Bote (erfahren / kompetent / meisterlich)', 'MU 11/12/14', 'LeP 16/18/23 INI 10/11/13+1W6', 'Wurf: FK 9/10/11 TP 1W6 RW 10/20/30',
    ]);
    expect(entries.map(e => e.data.lep)).toEqual([16, 18, 23]);
    expect(entries[2]).toMatchObject({ name: 'Bote (meisterlich)', data: { ini: '13+1W6', angriffe: [{ fk: 11, rw: '10/20/30' }] } });
    expect(new Set(entries.map(e => e.id)).size).toBe(3);
  });

  it.each(['LeP* 16', 'LeP**:16', 'LeP: 16', 'LeP16', 'LeP¹ 16'])('liest %s und bewahrt Fußnoten im Original', label => {
    const lines = ['Feuerwesen', 'MU 20 KL 6', label + ' INI:10+1W6', 'Biss: AT* 8 TP 1W6+2(+Feuer)** RW kurz', '*) Besondere Regel'];
    const [row] = wikiEntries(base + 'f.html', 'Feuerwesen', 'Untote', lines);
    expect(row?.data).toMatchObject({ lep: 16, ini: '10+1W6', angriffe: [{ at: 8, tp: '1W6+2' }], notizen: lines.join('\n') });
  });

  it('übernimmt nur ausgewiesene UK-Werte, erhält feste Werte und verändert keinen der beiden Einträge', () => {
    const [row] = wikiEntries(base + 'v.html', 'Vorlage', 'Untote', [
      'Vorlage', 'MU (UK) KL 7 CH (UK -1) GE (UK − 1) KK (UK+2)', 'LeP (UK) AsP (UK) KaP - INI (UK+2)',
      'AW (UK) SK (UK+2) ZK (UK+1) GS (UK)', 'Angriff: AT (UK) TP nach Waffe', 'Sonderfertigkeiten: wie UK',
    ]);
    const template = normalizeLibraryEntry(row).data as dsa5.Dsa5Kreatur;
    const body = dsa5.parseDsa5Werteblock('Wache\nMU 13 KL 14 CH 9 GE 12 KK 11\nLeP 22 KaP 20 INI 10+1W6 AW 5 SK -1 ZK 0 GS 7\nBiss: AT 12 TP 1W6\nSonderfertigkeiten: Finte').value;
    const before = structuredClone([template, body]);
    const result = dsa5.mitUrsprung(template, body);
    expect(result).toMatchObject({ eigenschaften: { MU: 13, KL: 7, CH: 8, GE: 11, KK: 13 }, lep: 22, ini: '12+1W6', aw: 5, sk: 1, zk: 1, gs: 7, angriffe: [{ at: 12 }], sonderfertigkeiten: ['Finte'] });
    expect(result.kap).toBeNull();
    expect(result.asp).toBeUndefined();
    expect(dsa5.fehlendeKampfwerte(result)).toEqual([]);
    expect(dsa5.fehlendeKampfwerte(dsa5.mitUrsprung(template, dsa5.leereKreatur()))).toEqual(['LeP', 'INI']);
    expect(() => dsa5.mitUrsprung(template, template)).toThrow('Ursprungskörper');
    result.angriffe[0]!.at = 1;
    expect([template, body]).toEqual(before);
  });

  it('trennt Teilwerte, Vorlagen, Übersichten, Beschreibungen, unlesbare Seiten und 404/410', async () => {
    const pages = new Map([
      [base + 'bestiarium.html', menu],
      [base + 'k.html', person],
      [base + 't.html', ['a', 'b', 'c', 'd', 'e'].map(x => link(x + '.html', x)).join('')],
      [base + 'a.html', '<div id="main"><p>MU 13 KK 9</p><p>LeP 10</p></div>'],
      [base + 'b.html', '<div id="main"><p>MU (UK) LeP (UK)</p></div>'],
      [base + 'c.html', '<div id="main"><p>Der Schwarm lebt im Wald.</p></div>'],
      [base + 'd.html', '<div id="main"><p>MU 12 LeP 10</p><p>MU 9 LeP 13</p></div>'],
    ]);
    const load = async (url: string) => pages.get(url) ?? null;
    const log: string[] = [];
    const quiet = await bestiary(load, msg => log.push(msg));
    expect(quiet).toHaveLength(3);
    expect(log.join(' ')).not.toContain('https://');
    expect(log.join(' ')).toContain('Übersichten: 2 · Beschreibungsseiten: 1 · Nicht erreichbar (404/410): 1 · Nicht sicher lesbar: 1');
    await bestiary(load, msg => log.push(msg), true);
    expect(log.join(' ')).toContain('a – Fehlt: INI');
    expect(log.join(' ')).toContain('Vorlage (Ursprungskörper)');
    expect(log.join(' ')).toContain('Nicht erreichbar (404/410) – ' + base + 'e.html');
    const db = openDatabase(':memory:');
    try {
      applyRulesets(db, [quiet]);
      expect(searchLibrary(db, { system: 'dsa5', q: 'Kreaturenvorlage' }).hits[0]?.status).toBe('Kreaturenvorlage');
      expect(searchLibrary(db, { system: 'dsa5', q: 'Unvollständig' }).total).toBe(1);
      expect(applyRulesets(db, [quiet])[0]?.unchanged).toBe(3);
    } finally { db.close(); }
  });

  it('verwendet bei ungelösten Alternativen keinen willkürlichen Kampfwert', () => {
    const [row] = wikiEntries(base + 'f.html', 'Formwandler', 'Tiere', ['MU 14 KL 10', 'LeP 8/12 INI 7/9+1W6']);
    expect(row?.data).toMatchObject({ lep: null, ini: null });
    expect(row?.tags).toContain('Unvollständig');
  });

  it('weist leere und strukturell defekte Importe zurück', async () => {
    await expect(bestiary(async () => '', () => {})).rejects.toThrow('Index');
    await expect(bestiary(async url => url.endsWith('bestiarium.html') ? menu : null, () => {})).rejects.toThrow('unvollständig');
  });

  it('ändert nur betroffene Einträge, erhält frühere Treffer und rollt bei ID-Konflikten alles zurück', () => {
    const db = openDatabase(':memory:');
    try {
      const [a, b] = rows();
      applyRulesets(db, [rows()]);
      const seq = () => db.prepare('SELECT value FROM seq').pluck().get();
      const before = seq();
      expect(applyRulesets(db, [rows()])[0]).toMatchObject({ unchanged: 2 });
      expect(seq()).toBe(before);
      const renamed = { ...a!, name: 'Läuferin' };
      expect(applyRulesets(db, [[renamed]])[0]).toMatchObject({ retained: 1, changed: 1 });
      expect(searchLibrary(db, { system: 'dsa5', q: 'Läuferin' }).total).toBe(1);
      expect(getEntry(db, b!.id)).not.toBeNull();
      const own = { ...b!, origin: 'manuell' as const, id: 'meine-variante', variantOf: b!.id };
      upsertEntry(db, own);
      const saved = getEntry(db, own.id);
      expect(() => applyRulesets(db, [[a!], [{ ...b!, id: own.id }]])).toThrow('Eigener Eintrag');
      expect(getEntry(db, a!.id)?.name).toBe('Läuferin');
      expect(getEntry(db, own.id)).toEqual(saved);
      expect(() => applyRulesets(db, [[a!, a!]])).toThrow('doppelter');
    } finally { db.close(); }
  });

  it('sperrt parallele Updates, behält den Bestand bei Netzabbruch und setzt beim nächsten Aufruf fort', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wc-rules-'));
    const db = openDatabase(join(dir, 'wuerfelchronist.db'));
    try {
      const first = updateRules(dir, false, async url => {
        if (url.endsWith('bestiarium.html')) return menu;
        if (url.endsWith('k.html')) return person;
        throw new Error('Netzabbruch');
      });
      await expect(updateRules(dir, true)).rejects.toThrow('bereits');
      await expect(first).rejects.toThrow('Netzabbruch');
      expect(searchLibrary(db, { system: 'dsa5' }).total).toBe(0);
      const resume = vi.fn(async () => animal);
      await updateRules(dir, false, resume);
      expect(resume).toHaveBeenCalledTimes(1);
      expect(searchLibrary(db, { system: 'dsa5', kind: 'nsc' }).total).toBe(1);
      expect(searchLibrary(db, { system: 'dsa5', kind: 'kreatur' }).total).toBe(1);
      expect(searchLibrary(db, { system: 'dnd2024' }).total).toBeGreaterThan(1000);
    } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
  }, 60_000);
});
