import { describe, expect, it } from 'vitest';
import { abschnitteAusFenster, sprecherName, sprecherZuordnen, stimmenGruppieren } from '../src';

// Kleine Zufallszahlen mit festem Startwert, damit der Test immer gleich läuft.
function zufall(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32;
    return seed / 2 ** 32 - 0.5;
  };
}

describe('Sprechererkennung', () => {
  it('nimmt aus den Fenstern nur Stücke mit genau einem Sprecher', () => {
    const a = abschnitteAusFenster([
      { id: 0, start: 0, end: 1 },
      { id: 1, start: 1, end: 3 },
      { id: 4, start: 3, end: 4 }, // zwei gleichzeitig
      { id: 2, start: 4, end: 4.1 }, // zu kurz
      { id: 3, start: 4.1, end: 9 },
    ], 20);
    expect(a).toEqual([{ start: 21, ende: 23, lokal: 0 }, { start: 24.1, ende: 29, lokal: 2 }]);
  });

  it('gruppiert verrauschte Stimmabdrücke von drei Personen richtig', () => {
    const r = zufall(42);
    const personen = [0, 1, 2].map(() => Array.from({ length: 64 }, () => r()));
    const abdruecke: number[][] = [];
    const wahr: number[] = [];
    for (let i = 0; i < 60; i++) {
      const p = [0, 1, 2, 1, 0, 2][i % 6]!;
      abdruecke.push(personen[p]!.map((x) => x + r() * 0.15));
      wahr.push(p);
    }
    const g = stimmenGruppieren(abdruecke, { schwelle: 0.6 });
    expect(new Set(g).size).toBe(3);
    // Gleiche Person → gleiche Gruppe, verschiedene Personen → verschiedene Gruppen
    for (let i = 0; i < 60; i++) for (let j = 0; j < 60; j++) expect(g[i] === g[j]).toBe(wahr[i] === wahr[j]);
    // Nummern nach erstem Auftreten
    expect(g.slice(0, 3)).toEqual([0, 1, 2]);
  });

  it('erzwingt eine gewünschte Anzahl', () => {
    const r = zufall(7);
    const personen = [0, 1, 2, 3].map(() => Array.from({ length: 32 }, () => r()));
    const abdruecke = Array.from({ length: 40 }, (_, i) => personen[i % 4]!.map((x) => x + r() * 0.1));
    expect(new Set(stimmenGruppieren(abdruecke, { anzahl: 2 })).size).toBe(2);
    expect(new Set(stimmenGruppieren(abdruecke, { anzahl: 4 })).size).toBe(4);
    expect(stimmenGruppieren([])).toEqual([]);
  });

  it('erhält die vorgegebene Anzahl auch bei ähnlichen Stimmen und gleichen Zentren', () => {
    const personen = [0, 0.02, 0.4, 0.42].map((winkel) => [Math.cos(winkel), Math.sin(winkel)]);
    const abdruecke = Array.from({ length: 24 }, (_, i) => personen[i % 4]!);
    const gruppen = stimmenGruppieren(abdruecke, { anzahl: 4 });
    expect(new Set(gruppen).size).toBe(4);
    for (let i = 0; i < gruppen.length; i++) expect(gruppen[i]).toBe(gruppen[i % 4]);
    const gleiche = stimmenGruppieren(Array.from({ length: 9 }, () => [1, 0]), { anzahl: 4 });
    expect(new Set(gleiche).size).toBe(4);
    expect(stimmenGruppieren([[1, 0]], { anzahl: 4 })).toEqual([0]);
    expect(stimmenGruppieren([], { anzahl: 4 })).toEqual([]);
    expect(() => stimmenGruppieren([[1, 0]], { anzahl: Infinity })).toThrow(RangeError);
    expect(() => stimmenGruppieren([[1, 0]], { anzahl: 1.5 })).toThrow(RangeError);
  });

  it('verliert beim Neuzuordnen keine gewünschte Gruppe', () => {
    const r = zufall(128);
    const abdruecke = Array.from({ length: 80 }, (_, i) => i % 4 === 0 ? [0, 0, 0] : [r(), r(), r()]);
    for (const anzahl of [1, 2, 4, 12, 100]) {
      const gruppen = stimmenGruppieren(abdruecke, { anzahl, gewichte: abdruecke.map((_, i) => i % 7 + 1) });
      expect(gruppen).toHaveLength(abdruecke.length);
      expect(new Set(gruppen).size).toBe(Math.min(anzahl, abdruecke.length));
    }
  });

  it('ordnet Textsegmente nach größter Überlappung zu', () => {
    const z = sprecherZuordnen(
      [{ start: 0, ende: 4 }, { start: 4, ende: 6 }, { start: 30, ende: 31 }],
      [{ start: 0, ende: 1, sprecher: 0 }, { start: 1, ende: 4.5, sprecher: 1 }, { start: 4.5, ende: 6, sprecher: 0 }],
    );
    expect(z).toEqual([1, 0, null]);
  });

  it('zeigt vergebene Namen, sonst „Sprecher n“', () => {
    expect(sprecherName('S2', { S2: 'Mira' })).toBe('Mira');
    expect(sprecherName('S3', { S2: 'Mira' })).toBe('Sprecher 3');
    expect(sprecherName('S3', {}, 'Speaker {n}')).toBe('Speaker 3');
    expect(sprecherName(null, {})).toBe('');
  });
});
