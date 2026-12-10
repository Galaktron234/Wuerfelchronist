import { act, cleanup, render, waitFor, within, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dnd2024, dsa5, type LibraryEntry, type SystemId } from '@wuerfelchronist/shared';
import { AppContext, erlaubterBereich, sichtbareBereiche, SECTIONS, type AppState } from '../src/lib/app-context';
import { activateAccountStore, type LocalStore } from '../src/lib/store';
import { LibraryView } from '../src/views/Library';
import { HeroesView } from '../src/views/Heroes';

let db: LocalStore;
const provider = (system: SystemId, node: React.ReactNode, online = false) => <AppContext.Provider value={{ user: { id: db.accountId! }, locale: 'de', online, abenteuerSystem: system } as AppState}>{node}</AppContext.Provider>;
const entry = (system: SystemId, name: string): LibraryEntry => ({ id: `${system}:monster`, system, kind: 'kreatur', name, origin: 'manuell', data: system === 'dsa5' ? dsa5.leereKreatur() : dnd2024.parseDndStatblock(name).value, tags: [], rulings: [], updatedAt: '2026-12-10' });
async function account() { db = await activateAccountStore(crypto.randomUUID()); return db; }
afterEach(async () => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); if (db) await db.delete(); });

describe('Abenteuerkontext', () => {
  it('erlaubt ohne Abenteuer nur Übersicht und Einstellungen, auch bei internem Seitenaufruf', () => {
    expect(sichtbareBereiche(null)).toEqual(['uebersicht', 'einstellungen']);
    for (const section of SECTIONS) {
      expect(erlaubterBereich(section, null)).toBe(section === 'einstellungen' ? 'einstellungen' : 'uebersicht');
      expect(erlaubterBereich(section, 'dsa5')).toBe(section);
      expect(erlaubterBereich(section, 'dnd2024')).toBe(section);
    }
  });

  it('filtert die Offline-Bibliothek und setzt beim Systemwechsel Suche und Kategorie zurück', async () => {
    await account();
    await db.saveLibrary(entry('dsa5', 'Aventurischer Wolf'));
    await db.saveLibrary(entry('dnd2024', 'Goblin Warrior'));
    const view = render(provider('dsa5', <LibraryView system="dsa5" />));
    await view.findByRole('button', { name: 'Aventurischer Wolf' });
    expect(view.queryByRole('button', { name: 'Goblin Warrior' })).toBeNull();
    expect(view.getByRole('option', { name: 'Liturgien' })).toBeDefined();
    expect(view.queryByRole('option', { name: 'Klassen' })).toBeNull();
    fireEvent.change(view.getByRole('searchbox'), { target: { value: 'Wolf' } });
    view.rerender(provider('dnd2024', <LibraryView system="dnd2024" />));
    expect((view.getByRole('searchbox') as HTMLInputElement).value).toBe('');
    await view.findByRole('button', { name: 'Goblin Warrior' });
    expect(view.queryByRole('button', { name: 'Aventurischer Wolf' })).toBeNull();
    expect(view.queryByRole('option', { name: 'Liturgien' })).toBeNull();
    expect(view.getByRole('option', { name: 'Klassen' })).toBeDefined();
  });

  it('verwirft eine verspätete Online-Suchantwort des vorigen Systems', async () => {
    await account();
    let antwort!: (value: Response) => void;
    const fetcher = vi.fn((url: string) => url.includes('system=dsa5') ? new Promise<Response>((resolve) => { antwort = resolve; }) : Promise.resolve(new Response(JSON.stringify({ hits: [{ id: 'dnd:1', name: 'Goblin Warrior', kind: 'kreatur', origin: 'regeldaten' }], total: 1 }))));
    vi.stubGlobal('fetch', fetcher);
    const view = render(provider('dsa5', <LibraryView system="dsa5" />, true));
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    view.rerender(provider('dnd2024', <LibraryView system="dnd2024" />, true));
    await view.findByRole('button', { name: 'Goblin Warrior' });
    await act(async () => { antwort(new Response(JSON.stringify({ hits: [{ id: 'dsa:1', name: 'Aventurischer Wolf', kind: 'kreatur', origin: 'regeldaten' }], total: 1 }))); });
    expect(view.queryByRole('button', { name: 'Aventurischer Wolf' })).toBeNull();
    expect(view.getByRole('button', { name: 'Goblin Warrior' })).toBeDefined();
  });

  it('zeigt nur die zum System passenden Helden und Importwege', async () => {
    await account();
    await db.saveDoc({ type: 'held', id: 'held:dnd', system: 'dnd2024', parentId: null, deleted: false, data: { held: dnd2024.neuerDndHeld('Mira') } });
    const view = render(provider('dsa5', <HeroesView system="dsa5" />));
    expect(view.getByRole('button', { name: 'Aus Optolith importieren' })).toBeDefined();
    expect(view.queryByRole('button', { name: '+ D&D-Held anlegen' })).toBeNull();
    expect(view.queryByLabelText('oder JSON-Datei von D&D Beyond')).toBeNull();
    await waitFor(() => expect(view.getByText(/Noch keine Helden/)).toBeDefined());
    expect(view.queryByRole('button', { name: /Mira/ })).toBeNull();
    view.rerender(provider('dnd2024', <HeroesView system="dnd2024" />));
    await view.findByRole('button', { name: /Mira/ });
    expect(within(view.getByRole('list', { name: 'Helden' })).getByText('Mira')).toBeDefined();
    expect(view.queryByLabelText('Aus Optolith importieren')).toBeNull();
    expect(view.getByRole('button', { name: '+ D&D-Held anlegen' })).toBeDefined();
    expect(view.getByLabelText('oder JSON-Datei von D&D Beyond')).toBeDefined();
  });
});
