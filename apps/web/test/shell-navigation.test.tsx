import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Abenteuer, Kampagne, dnd2024, dsa5, type LibraryEntry, type SystemId } from '@wuerfelchronist/shared';
import { App } from '../src/App';
import { activateAccountStore, rememberUser, type LocalStore } from '../src/lib/store';

vi.mock('../src/lib/sync', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/sync')>(),
  syncDocuments: vi.fn(async () => undefined),
  syncLibrary: vi.fn(async () => undefined),
}));

let db: LocalStore | undefined;
beforeEach(() => {
  localStorage.clear();
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
});
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await rememberUser('');
  if (db) await db.delete();
  db = undefined;
});

const adventureNames = { dsa5: 'Nebel über Gareth', dnd2024: 'Die verlassene Mine' };
const monsterNames = { dsa5: 'Aventurischer Wolf', dnd2024: 'Goblin Warrior' };

async function openApp(selected: SystemId | null = null) {
  const user = { id: crypto.randomUUID(), username: 'testuser', displayName: 'Testperson', isAdmin: false, locale: 'de' as const };
  db = await activateAccountStore(user.id);
  for (const system of ['dsa5', 'dnd2024'] as const) {
    await db.saveDoc({ id: `kampagne:${system}`, type: 'kampagne', parentId: null, system, deleted: false, data: Kampagne.parse({ name: system, system }) });
    await db.saveDoc({ id: `abenteuer:${system}`, type: 'abenteuer', parentId: `kampagne:${system}`, system, deleted: false, data: Abenteuer.parse({ name: adventureNames[system], system }) });
    const entry: LibraryEntry = { id: `${system}:monster`, system, kind: 'kreatur', name: monsterNames[system], origin: 'manuell', data: system === 'dsa5' ? dsa5.leereKreatur() : dnd2024.parseDndStatblock(monsterNames[system]).value, tags: [], rulings: [], updatedAt: '2026-12-10' };
    await db.saveLibrary(entry);
  }
  await db.saveDoc({ id: 'held:dnd', type: 'held', system: 'dnd2024', parentId: null, deleted: false, data: { held: dnd2024.neuerDndHeld('Mira') } });
  if (selected) localStorage.setItem(`wuerfelchronist.${user.id}.abenteuer`, `abenteuer:${selected}`);
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/auth/me') return new Response(JSON.stringify({ user }), { headers: { 'content-type': 'application/json' } });
    throw new Error(`Unexpected request: ${url}`);
  }));
  const view = render(<App />);
  const nav = await view.findByRole('navigation', { name: 'Hauptnavigation' });
  await view.findByRole('heading', { name: selected ? 'Spieltisch' : 'Kampagnen und Abenteuer' });
  return { view, nav, main: view.getByRole('main') };
}

describe('Navigation der vollständigen App', () => {
  it('bietet ohne gewähltes Abenteuer keine Vorbereitungsbereiche an', async () => {
    const { nav } = await openApp();
    expect(within(nav).getByRole('button', { name: 'Kampagnen & Abenteuer' })).toBeDefined();
    expect(within(nav).getByRole('button', { name: 'Einstellungen' })).toBeDefined();
    expect(within(nav).queryByText('Vorbereitung', { selector: 'summary' })).toBeNull();
    for (const name of ['Bibliothek', 'Begegnungen', 'Helden', 'Würfelkamera', 'Spieltisch', 'Logbuch']) {
      expect(within(nav).queryByRole('button', { name, hidden: true })).toBeNull();
    }
  });

  it('öffnet Bibliothek und Helden über Vorbereitung und bindet beide nach Abenteuerwechsel an das neue System', async () => {
    const { view, nav, main } = await openApp('dsa5');
    for (const system of ['dsa5', 'dnd2024'] as const) {
      if (system === 'dnd2024') {
        fireEvent.click(within(nav).getByRole('button', { name: 'Kampagnen & Abenteuer' }));
        const campaign = await view.findByRole('region', { name: 'dnd2024' });
        fireEvent.click(within(campaign).getByRole('button', { name: 'Öffnen' }));
        await view.findByRole('heading', { name: adventureNames[system] });
      }
      const summary = within(nav).getByText('Vorbereitung', { selector: 'summary' });
      const preparation = summary.parentElement as HTMLDetailsElement;
      expect(preparation.open).toBe(false);
      for (const name of ['Bibliothek', 'Helden']) {
        const links = within(nav).getAllByRole('button', { name, hidden: true });
        expect(links).toHaveLength(1);
        expect(links[0]!.closest('details')).toBe(preparation);
      }
      fireEvent.click(summary);
      expect(preparation.open).toBe(true);
      const library = within(nav).getByRole('button', { name: 'Bibliothek' });
      library.focus();
      fireEvent.click(library);
      await within(main).findByRole('button', { name: monsterNames[system] });
      expect(within(main).queryByRole('button', { name: monsterNames[system === 'dsa5' ? 'dnd2024' : 'dsa5'] })).toBeNull();
      expect(document.activeElement).toBe(main);
      const heroes = within(nav).getByRole('button', { name: 'Helden' });
      heroes.focus();
      fireEvent.click(heroes);
      await within(main).findByRole('heading', { name: 'Helden' });
      await waitFor(() => expect(document.activeElement).toBe(main));
      if (system === 'dsa5') {
        await within(main).findByText(/Noch keine Helden/);
        expect(within(main).queryByRole('button', { name: /Mira/ })).toBeNull();
        expect(within(main).getByRole('button', { name: 'Aus Optolith importieren' })).toBeDefined();
      } else {
        await within(main).findByRole('button', { name: /Mira/ });
        expect(within(main).queryByRole('button', { name: 'Aus Optolith importieren' })).toBeNull();
        expect(within(main).getByLabelText('oder JSON-Datei von D&D Beyond')).toBeDefined();
      }
    }
  });

  it('schließt Bereiche mit Escape zum Toggle und nach Navigation mit Fokus im Hauptbereich', async () => {
    const { view, nav, main } = await openApp();
    const toggle = within(nav).getByRole('button', { name: 'Bereiche' });
    const settings = within(nav).getByRole('button', { name: 'Einstellungen' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.focus();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    settings.focus();
    fireEvent.keyDown(settings, { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
    fireEvent.click(toggle);
    settings.focus();
    fireEvent.click(settings);
    await view.findByRole('heading', { name: 'Einstellungen' });
    await waitFor(() => expect(toggle.getAttribute('aria-expanded')).toBe('false'));
    expect(document.activeElement).toBe(main);
  });

  it('schließt Bereiche auch beim erneuten Öffnen des aktuellen Abenteuers', async () => {
    const { view, nav, main } = await openApp('dsa5');
    fireEvent.click(within(nav).getByRole('button', { name: 'Abenteuer' }));
    await view.findByRole('heading', { name: adventureNames.dsa5 });
    const toggle = within(nav).getByRole('button', { name: 'Bereiche' });
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const currentAdventure = within(nav).getByRole('button', { name: /Nebel über Gareth/ });
    currentAdventure.focus();
    fireEvent.click(currentAdventure);
    await waitFor(() => expect(toggle.getAttribute('aria-expanded')).toBe('false'));
    expect(document.activeElement).toBe(main);
  });

  it('lässt Escape im Konfliktportal ohne Wirkung auf das offene Bereichemenü und den Dialogfokus', async () => {
    const { view, nav } = await openApp();
    const local = (await db!.docs.get('kampagne:dsa5'))!;
    await act(async () => {
      await db!.conflicts.put({ id: local.id, local, server: { ...local, version: 1, data: { ...local.data, name: 'Serverkampagne' } }, reason: 'version' });
    });
    const toggle = within(nav).getByRole('button', { name: 'Bereiche' });
    fireEvent.click(toggle);
    fireEvent.click(await within(nav).findByRole('button', { name: '1 Konflikt(e) lösen' }));
    const dialog = await view.findByRole('dialog', { name: 'Abgleich-Konflikte' });
    expect(nav.contains(dialog)).toBe(false);
    const close = within(dialog).getByRole('button', { name: 'Schließen' });
    close.focus();
    fireEvent.keyDown(close, { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(view.getByRole('dialog', { name: 'Abgleich-Konflikte' })).toBe(dialog);
    expect(document.activeElement).toBe(close);
  });
});
