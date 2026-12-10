import { beforeEach, describe, expect, it } from 'vitest';
import { initialRoute, OVERVIEW, parseRoute, recalledView, rememberView, routeForSection, routeHash, routeWithView, writeRoute } from '../src/lib/navigation';

beforeEach(() => { localStorage.clear(); history.replaceState(null, '', '/'); });

describe('Dauerhafte Arbeitsbereich-Adressen', () => {
  it('stellt Abenteuer, Bereich, Unterreiter und konkreten Datensatz exakt aus der Adresse wieder her', () => {
    const route = { section: 'abenteuer' as const, abenteuerId: 'abenteuer:die mine', tab: 'nscs', item: 'nsc:Léon/1' };
    // IDs may contain punctuation and Unicode, but whitespace is intentionally rejected.
    route.abenteuerId = 'abenteuer:die-mine';
    const hash = routeHash(route);
    expect(hash).toContain('abenteuer%3Adie-mine');
    expect(parseRoute(hash)).toEqual(route);
    writeRoute(route, 'account-a');
    expect(initialRoute('account-a')).toEqual(route);
  });

  it('öffnet ohne Direktadresse immer die Übersicht und trennt History-Einträge verschiedener Konten', () => {
    localStorage.setItem('wuerfelchronist.account-a.abenteuer', 'alte-auswahl');
    expect(initialRoute('account-a')).toEqual(OVERVIEW);
    writeRoute({ section: 'logbuch', abenteuerId: 'privat-a', tab: 'chronik' }, 'account-a');
    expect(initialRoute('account-b')).toEqual(OVERVIEW);
    expect(location.hash).toBe('#/uebersicht');
  });

  it('weist unbekannte Bereiche, kaputte Kodierung, doppelte Parameter und Steuerzeichen eindeutig zurück', () => {
    for (const hash of ['#/bibliothek', '#/abenteuer/a/unbekannt', '#/abenteuer/%ZZ/helden', '#/abenteuer/%0A/helden', '#/abenteuer/a/helden?tab=a&tab=b', '#/abenteuer/a/helden?item=', '#/einstellungen?filter=alles', '#/abenteuer/a/helden?tab=../x']) {
      expect(parseRoute(hash).invalid, hash).toBe(true);
    }
  });

  it('merkt Unteransichten pro Konto, Abenteuer und Bereich, ohne Suche oder Filter zu speichern', () => {
    const saved = { section: 'bibliothek' as const, abenteuerId: 'a', tab: 'zauber', item: 'zauber:1' };
    expect(rememberView('account-a', saved)).toBe(true);
    const target = routeForSection({ section: 'logbuch', abenteuerId: 'a' }, 'bibliothek');
    expect(recalledView('account-a', target)).toEqual(saved);
    expect(recalledView('account-b', target)).toEqual(target);
    expect(recalledView('account-a', { ...target, abenteuerId: 'b' })).toEqual({ ...target, abenteuerId: 'b' });
    expect(routeWithView(saved, { tab: 'kreatur' })).toEqual({ section: 'bibliothek', abenteuerId: 'a', tab: 'kreatur' });
    expect(routeWithView(saved, { item: null })).toEqual({ section: 'bibliothek', abenteuerId: 'a', tab: 'zauber' });
  });
});
