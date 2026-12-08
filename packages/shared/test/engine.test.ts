import { describe, expect, it } from 'vitest';
import { checkAll, t, type Rule } from '../src';

const rule: Rule<{ v: number }> = {
  id: 'test.positiv',
  description: 'v muss positiv sein',
  check: (x) => (x.v > 0 ? [] : [{ ruleId: 'test.positiv', severity: 'warnung', messageKey: 'regel.wertFehlt', params: { feld: 'v' }, path: 'v' }]),
};

describe('Regel-Engine', () => {
  it('meldet Verstöße', () => {
    expect(checkAll({ v: 0 }, 'a', [rule], { data: undefined }).ok).toBe(false);
  });
  it('SL-Entscheid übersteuert nur das betroffene Objekt und bleibt sichtbar', () => {
    const ruling = { ruleId: 'test.positiv', targetId: 'a', reason: 'Am Tisch so entschieden', author: 'SL', decidedAt: '2026-12-08' };
    const ra = checkAll({ v: 0 }, 'a', [rule], { data: undefined }, [ruling]);
    expect(ra.ok).toBe(true);
    expect(ra.issues[0]?.ruling?.reason).toBe('Am Tisch so entschieden');
    expect(checkAll({ v: 0 }, 'b', [rule], { data: undefined }, [ruling]).ok).toBe(false);
  });
  it('lehnt Regeln ab, die fremde Kennungen melden', () => {
    const bad: Rule<{ v: number }> = { ...rule, id: 'x.y' };
    expect(() => checkAll({ v: 0 }, 'a', [bad], { data: undefined })).toThrow();
  });
  it('übersetzt Meldungen', () => {
    expect(t('de', 'regel.wertFehlt', { feld: 'INI' })).toMatch(/^INI fehlt/);
    expect(t('en', 'regel.wertFehlt', { feld: 'INI' })).toMatch(/^INI is missing/);
  });
});
