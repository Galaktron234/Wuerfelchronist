import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { dsa5 } from '../src';

const DIR = resolve(import.meta.dirname, '../../../data/dsa5/optolith-1.5.2');
const read = (lang: string, f: string) => {
  try {
    return (parse(readFileSync(resolve(DIR, lang, `${f}.yaml`), 'utf8')) ?? []) as dsa5.OptolithRow[];
  } catch {
    return [];
  }
};
const files = [...dsa5.OPTOLITH_FILES.map((f) => f.file), 'Attributes', 'Books', 'Properties', 'Aspects', 'MagicalTraditions', 'BlessedTraditions', 'CombatTechniques', 'EquipmentGroups'];
const data: dsa5.OptolithData = Object.fromEntries(files.map((f) => [f, { univ: read('univ', f), de: read('de-DE', f), en: read('en-US', f) }]));
const entries = dsa5.optolithToEntries(data, '2026-12-08T00:00:00Z');
const find = (name: string) => entries.find((e) => e.name === name);

describe('Optolith-Import', () => {
  it('liefert alle Bereiche', () => {
    const kinds = new Set(entries.map((e) => e.kind));
    for (const k of ['zauber', 'liturgie', 'sonderfertigkeit', 'vorteil', 'nachteil', 'talent', 'waffe', 'ruestung', 'alchimie', 'zustand']) {
      expect(kinds.has(k as never), k).toBe(true);
    }
    expect(entries.length).toBeGreaterThan(3000);
    expect(entries.some((e) => e.id.endsWith('_0'))).toBe(false);
    expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length);
  });

  it('Adlerauge: Probe, Merkmal, Quelle, englischer Name', () => {
    const e = find('Adlerauge')!;
    expect(e.kind).toBe('zauber');
    const w = (e.data as { werte: Record<string, unknown> }).werte;
    expect(w.probe).toEqual(['KL', 'IN', 'FF']);
    expect(w.ic).toBe('B');
    expect(w.traditionen).toEqual(['Elfen', 'Druiden']);
    expect(e.source?.title).toBe('Regelwerk');
    expect(e.source?.page).toBe('287');
    expect(e.tags).toContain('Eagle Eye');
    expect(e.source?.url).toContain('ulisses-regelwiki.de');
  });

  it('Waffen landen bei Waffen mit Kampftechnik', () => {
    const dolch = find('Dolch')!;
    expect(dolch.kind).toBe('waffe');
    const special = (dolch.data as { werte: { special: Record<string, unknown> } }).werte.special;
    expect(special.kampftechnik).toBe('Dolche');
  });

  it('Namen aus Werteblöcken werden vergleichbar', () => {
    expect(dsa5.normalisiereRegelname('Wuchtschlag II')).toBe('wuchtschlag');
    expect(dsa5.normalisiereRegelname('Finte I (Dolche)')).toBe('finte');
    const sf = new Set(entries.filter((e) => e.kind === 'sonderfertigkeit').map((e) => dsa5.normalisiereRegelname(e.name)));
    expect(sf.has('wuchtschlag')).toBe(true);
  });
});
