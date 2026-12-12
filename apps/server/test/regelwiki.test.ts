import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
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
