import { describe, expect, it } from 'vitest';
import { checkAll, dnd2024, dsa5 } from '../src';

// Beispieltext im Format der Regeln 2024. Werte sind Testdaten, keine Regelquelle.
const DND_TEXT = `Testgoblin
Small Fey (Goblinoid), Chaotic Neutral
AC 15 Initiative +2 (12)
HP 10 (3d6)
Speed 30 ft.
MOD SAVE MOD SAVE MOD SAVE
Str 8 −1 −1 Dex 15 +2 +2 Con 10 +0 +0
Int 10 +0 +0 Wis 8 −1 −1 Cha 8 −1 −1
Skills Stealth +6
Senses Darkvision 60 ft.; Passive Perception 9
Languages Common, Goblin
CR 1/4 (XP 50; PB +2)
Traits
Nimble Escape. The goblin takes the Disengage or Hide action.
Actions
Scimitar. Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2) Slashing damage.`;

describe('D&D-Werteblock-Parser', () => {
  it('verliert keine Immunitäten, Rettungswürfe, Sinne oder unerkannte Zeilen', () => {
    const text = DND_TEXT.replace('Skills Stealth +6', 'Skills Stealth +6\nSaving Throws Dex +6\nImmunities Fire; Poisoned\nResistances Cold\nUnknown rule: preserve this');
    const r = dnd2024.parseDndStatblock(text);
    expect(r.value.savingThrows.dex).toBe(6);
    expect(r.value.skills.Stealth).toBe(6);
    expect(r.value.damageImmunities).toEqual(['Fire']);
    expect(r.value.conditionImmunities).toEqual(['Poisoned']);
    expect(r.value.damageResistances).toEqual(['Cold']);
    expect(r.value.senses.Darkvision).toBe('60 ft.');
    expect(r.value.languages).toBe('Common, Goblin');
    expect(r.value.rawText).toBe(text);
    expect(r.value.unparsed).toContain('Unknown rule: preserve this');
    expect(r.unsure).toContain('Unknown rule: preserve this');
  });

  it('zeigt auch regelabweichende Attribute ohne Absturz an', () => {
    expect(dnd2024.formatModifier(35)).toBe('–');
    expect(dnd2024.formatModifier(0)).toBe('–');
  });
  it('erkennt alle Kernwerte', () => {
    const r = dnd2024.parseDndStatblock(DND_TEXT);
    expect(r.name).toBe('Testgoblin');
    expect(r.value).toMatchObject({ size: 'Small', ac: 15, initiative: 2, hp: 10, hpFormula: '3d6', cr: 0.25, xp: 50, proficiencyBonus: 2 });
    expect(r.value.abilities).toEqual({ str: 8, dex: 15, con: 10, int: 10, wis: 8, cha: 8 });
    expect(r.value.speed).toEqual({ walk: '30 ft.' });
    expect(r.value.traits).toHaveLength(1);
    expect(r.value.actions[0]?.name).toBe('Scimitar');
    expect(r.unsure).toEqual([]);
  });
  it('meldet fehlende Werte statt zu raten', () => {
    const r = dnd2024.parseDndStatblock('Unvollständig\nAC 12\nStr 10');
    expect(r.value.hp).toBeNull();
    expect(r.unsure).toContain('hp');
    const check = checkAll(r.value, 'x', dnd2024.dndMonsterRules, { data: undefined });
    expect(check.open.map((i) => i.path)).toContain('hp');
  });
  it('erkennt falsche EP zum HG', () => {
    const r = dnd2024.parseDndStatblock(DND_TEXT.replace('XP 50', 'XP 75'));
    const check = checkAll(r.value, 'x', dnd2024.dndMonsterRules, { data: undefined });
    expect(check.open[0]?.ruleId).toBe('dnd2024.monster.ep-zu-hg');
  });
});

// Beispieltext im Stil eines DSA5-Werteblocks. Werte sind Testdaten.
const DSA_TEXT = `Testwolf
MU 12 KL 10 IN 13 CH 9 FF 11 GE 13 KO 14 KK 14
LeP 30 AsP – KaP – INI 13+1W6
VW 7 SK 1 ZK 2 GS 8
Biss: AT 12 PA 6 TP 1W6+2 RW kurz
RS/BE 1/0
Sonderfertigkeiten: Verbeißen, Unbekannte SF
Typus: Tier`;

describe('DSA5-Werteblock-Parser', () => {
  it('erkennt Werte und Angriffe', () => {
    const r = dsa5.parseDsa5Werteblock(DSA_TEXT);
    expect(r.name).toBe('Testwolf');
    expect(r.value.eigenschaften).toMatchObject({ MU: 12, KK: 14 });
    expect(r.value).toMatchObject({ lep: 30, asp: null, ini: '13+1W6', vw: 7, sk: 1, zk: 2, gs: 8, rs: 1, be: 0, typus: 'Tier' });
    expect(r.value.angriffe[0]).toMatchObject({ name: 'Biss', at: 12, pa: 6, tp: '1W6+2', rw: 'kurz' });
    expect(r.unsure).toEqual([]);
  });
  it('prüft Sonderfertigkeiten gegen Regeldaten', () => {
    const r = dsa5.parseDsa5Werteblock(DSA_TEXT);
    const data = { sonderfertigkeiten: new Set(['verbeißen']), zauber: new Set<string>() };
    const check = checkAll(r.value, 'w', dsa5.dsa5KreaturRules, { data });
    expect(check.open).toHaveLength(1);
    expect(check.open[0]).toMatchObject({ ruleId: 'dsa5.kreatur.unbekannt', params: { name: 'Unbekannte SF' } });
  });
  it('meldet fehlende INI wie im Ilka-Beispiel', () => {
    const r = dsa5.parseDsa5Werteblock('Ilka\nLeP 22 AsP 34\nSichel: AT 14 TP 1W6+3');
    const check = checkAll(r.value, 'ilka', dsa5.dsa5KreaturRules, { data: null });
    expect(check.open.some((i) => i.path === 'ini')).toBe(true);
  });
});
