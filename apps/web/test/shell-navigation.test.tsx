import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Abenteuer, Kampagne, dnd2024, dsa5, type LibraryEntry, type SystemId } from '@wuerfelchronist/shared';
import { App } from '../src/App';
import { routeHash } from '../src/lib/navigation';
import { syncDocuments } from '../src/lib/sync';
import { flushAutosaves, queueAutosave } from '../src/lib/autosave';
import { activateAccountStore, rememberUser, type LocalStore } from '../src/lib/store';

vi.mock('../src/lib/sync', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/sync')>(),
  syncDocuments: vi.fn(async () => undefined),
  syncLibrary: vi.fn(async () => undefined),
}));

let db: LocalStore | undefined;
beforeEach(() => {
  localStorage.clear();
  history.replaceState(null, '', '/');
  vi.mocked(syncDocuments).mockResolvedValue(undefined as never);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
});
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await rememberUser('');
  if (db) { await flushAutosaves(db); await db.delete(); }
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
  if (selected) history.replaceState(null, '', routeHash({ section: 'spieltisch', abenteuerId: `abenteuer:${selected}` }));
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/auth/me') return new Response(JSON.stringify({ user }), { headers: { 'content-type': 'application/json' } });
    throw new Error(`Unexpected request: ${url}`);
  }));
  const view = render(<App />);
  const nav = await view.findByRole('navigation', { name: 'Hauptnavigation' });
  await view.findByRole('heading', { name: selected ? 'Spieltisch' : 'Kampagnen und Abenteuer' });
  return { view, nav, main: view.getByRole('main'), user };
}

describe('Navigation der vollständigen App', () => {
  it('öffnet die Übersicht und bietet ohne Abenteuer keine kontextabhängigen Bereiche an', async () => {
    const { nav } = await openApp();
    expect(within(nav).getByRole('link', { name: 'Kampagnen & Abenteuer' })).toBeDefined();
    expect(within(nav).getByRole('link', { name: 'Einstellungen' })).toBeDefined();
    for (const name of ['Bibliothek', 'Begegnungen', 'Helden', 'Würfelkamera', 'Spieltisch', 'Logbuch', 'Vorbereitung']) {
      expect(within(nav).queryByRole('link', { name, hidden: true })).toBeNull();
    }
  });

  it('erbt das Kontotheme, ignoriert alte Systemfarben und speichert Ausnahmen pro Abenteuer', async () => {
    const { view, nav, main } = await openApp('dsa5');
    const go = (name: string) => fireEvent.click(within(nav).getByRole('link', { name }));
    const theme = (id: string) => waitFor(() => expect(document.documentElement.dataset.theme).toBe(id));
    await db!.updateDoc('abenteuer:dsa5', data => ({ ...data, themeId: 'aventurien' }));
    go('Einstellungen');
    fireEvent.click(await within(main).findByRole('radio', { name: /Abendlicht/ }));
    await theme('duester');
    go('Abenteuer');
    fireEvent.click(await view.findByRole('tab', { name: 'Einstellungen' }));
    expect((await view.findByRole('radio', { name: /Kontotheme/ }) as HTMLInputElement).checked).toBe(true);
    await theme('duester');
    fireEvent.click(view.getByRole('radio', { name: 'Pergament' }));
    await theme('aventurien');
    go('Bibliothek');
    await view.findByRole('heading', { name: 'Bibliothek' });
    await theme('aventurien');
    go('Kampagnen & Abenteuer');
    await view.findByRole('heading', { name: 'Kampagnen und Abenteuer' });
    await theme('duester');
    go('Abenteuer');
    fireEvent.click(await view.findByRole('radio', { name: /Kontotheme/ }));
    await theme('duester');
    await waitFor(async () => expect((await db!.docs.get('abenteuer:dsa5'))?.data.themeOverride).toBeNull());
  });

  it('bindet Bibliothek und Helden nach Abenteuerwechsel an das neue System', async () => {
    const { view, nav, main } = await openApp('dsa5');
    for (const system of ['dsa5', 'dnd2024'] as const) {
      if (system === 'dnd2024') {
        fireEvent.click(within(nav).getByRole('link', { name: 'Kampagnen & Abenteuer' }));
        const campaign = await view.findByRole('region', { name: 'dnd2024' });
        fireEvent.click(within(campaign).getByRole('button', { name: 'Öffnen' }));
        await view.findByRole('heading', { name: adventureNames[system] });
      }
      fireEvent.click(within(nav).getByRole('link', { name: 'Bibliothek' }));
      await within(main).findByRole('button', { name: monsterNames[system] });
      expect(within(main).queryByRole('button', { name: monsterNames[system === 'dsa5' ? 'dnd2024' : 'dsa5'] })).toBeNull();
      expect(document.activeElement).toBe(main);
      fireEvent.click(within(nav).getByRole('link', { name: 'Helden' }));
      await within(main).findByRole('heading', { name: 'Helden' });
      if (system === 'dsa5') {
        await within(main).findByText(/Noch keine Helden/);
        expect(within(main).queryByRole('button', { name: /Mira/ })).toBeNull();
      } else {
        await within(main).findByRole('button', { name: /Mira/ });
        expect(within(main).getByLabelText('oder JSON-Datei von D&D Beyond')).toBeDefined();
      }
    }
  });

  it('stellt eine Bibliotheks-Detailansicht nach Remount und erneutem Bereichswechsel wieder her', async () => {
    const { view, nav } = await openApp('dnd2024');
    fireEvent.click(within(nav).getByRole('link', { name: 'Bibliothek' }));
    fireEvent.click(await view.findByRole('button', { name: 'Goblin Warrior' }));
    await view.findByRole('heading', { name: 'Goblin Warrior' });
    await waitFor(() => expect(location.hash).toContain('item=dnd2024%3Amonster'));
    const address = location.hash;
    view.unmount();
    const again = render(<App />);
    await again.findByRole('heading', { name: 'Goblin Warrior' });
    expect(location.hash).toBe(address);
    const navigation = again.getByRole('navigation', { name: 'Hauptnavigation' });
    fireEvent.click(within(navigation).getByRole('link', { name: 'Logbuch' }));
    await again.findByRole('heading', { name: 'Logbuch' });
    fireEvent.click(within(navigation).getByRole('link', { name: 'Bibliothek' }));
    await again.findByRole('heading', { name: 'Goblin Warrior' });
    expect(location.hash).toBe(address);
  });

  it('verwendet Browser-Zurück und Vorwärts auch nach normalen Link-Klicks', async () => {
    const { view, nav } = await openApp('dsa5');
    fireEvent.click(within(nav).getByRole('link', { name: 'Bibliothek' }));
    await view.findByRole('heading', { name: 'Bibliothek' });
    fireEvent.click(within(nav).getByRole('link', { name: 'Einstellungen' }));
    await view.findByRole('heading', { name: 'Einstellungen' });
    act(() => history.back());
    await view.findByRole('heading', { name: 'Bibliothek' });
    act(() => history.forward());
    await view.findByRole('heading', { name: 'Einstellungen' });
  });

  it('behält eine fehlende Abenteueradresse und zeigt eine Rückkehrmöglichkeit statt eines anderen Abenteuers', async () => {
    const { view } = await openApp('dsa5');
    await act(async () => {
      history.pushState(null, '', '#/abenteuer/abenteuer%3Afehlt/logbuch');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await view.findByRole('heading', { name: 'Abenteuer nicht verfügbar' });
    expect(location.hash).toContain('abenteuer%3Afehlt/logbuch');
    expect(view.queryByRole('heading', { name: 'Logbuch' })).toBeNull();
    fireEvent.click(view.getByRole('button', { name: 'Zur Abenteuerübersicht' }));
    await view.findByRole('heading', { name: 'Kampagnen und Abenteuer' });
  });

  it('schließt das Tabletmenü bei Escape und nach erfolgreicher Navigation mit sinnvollem Fokus', async () => {
    const { view, nav, main } = await openApp();
    const toggle = within(nav).getByRole('button', { name: 'Bereiche' });
    const settings = within(nav).getByRole('link', { name: 'Einstellungen' });
    fireEvent.click(toggle);
    settings.focus();
    fireEvent.keyDown(settings, { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
    fireEvent.click(toggle);
    fireEvent.click(settings);
    await view.findByRole('heading', { name: 'Einstellungen' });
    await waitFor(() => expect(toggle.getAttribute('aria-expanded')).toBe('false'));
    expect(document.activeElement).toBe(main);
  });

  it('lässt Escape im Konfliktportal ohne Wirkung auf das offene Bereichemenü', async () => {
    const { view, nav } = await openApp();
    const local = (await db!.docs.get('kampagne:dsa5'))!;
    await act(async () => {
      await db!.conflicts.put({ id: local.id, local, server: { ...local, version: 1, data: { ...local.data, name: 'Serverkampagne' } }, reason: 'version' });
    });
    const toggle = within(nav).getByRole('button', { name: 'Bereiche' });
    fireEvent.click(toggle);
    fireEvent.click(await view.findByRole('button', { name: '1 Konflikt(e) lösen' }));
    const dialog = await view.findByRole('dialog', { name: 'Abgleich-Konflikte' });
    const close = within(dialog).getByRole('button', { name: 'Schließen' });
    close.focus();
    fireEvent.keyDown(close, { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(close);
  });
  it('erhält den Verlauf, wenn Speichern bei Zurück fehlschlägt, und erlaubt danach denselben Zurück-Schritt', async () => {
    const { view, nav } = await openApp('dsa5');
    const beginning = location.hash;
    fireEvent.click(within(nav).getByRole('link', { name: 'Einstellungen' }));
    await view.findByRole('heading', { name: 'Einstellungen' });
    const settings = location.hash;
    const doc = (await db!.docs.get('abenteuer:dsa5'))!;
    const update = vi.spyOn(db!, 'updateDoc').mockRejectedValue(new Error('quota'));
    act(() => queueAutosave(db!, doc.id, doc.data, (data) => ({ ...data, beschreibung: 'Offener Entwurf' }), 60_000));
    act(() => history.back());
    await view.findByText(/Die Ansicht konnte nicht gewechselt werden/);
    await waitFor(() => expect(location.hash).toBe(settings));
    expect(view.getByRole('heading', { name: 'Einstellungen' })).toBeDefined();
    update.mockRestore();
    act(() => history.back());
    await view.findByRole('heading', { name: 'Spieltisch' });
    expect(location.hash).toBe(beginning);
    expect((await db!.docs.get(doc.id))?.data.beschreibung).toBe('Offener Entwurf');
    act(() => history.forward());
    await view.findByRole('heading', { name: 'Einstellungen' });
  });

  it('repariert eine ungültige Adresse über die Hauptnavigation und dupliziert die aktive Seite nicht', async () => {
    const { view, nav } = await openApp();
    await act(async () => {
      history.pushState(null, '', '#/keine-seite');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await view.findByRole('heading', { name: 'Diese Adresse ist ungültig' });
    fireEvent.click(within(nav).getByRole('link', { name: 'Kampagnen & Abenteuer' }));
    await view.findByRole('heading', { name: 'Kampagnen und Abenteuer' });
    expect(location.hash).toBe('#/uebersicht');
    const index = history.state.wuerfelchronistIndex;
    fireEvent.click(within(nav).getByRole('link', { name: 'Kampagnen & Abenteuer' }));
    await act(async () => undefined);
    expect(history.state.wuerfelchronistIndex).toBe(index);
  });

  it('behält eine Direktadresse während eines langsamen ersten Dokumentabgleichs', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    let release!: () => void;
    vi.mocked(syncDocuments).mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => { release = resolve; });
      await db!.saveDoc({ id: 'abenteuer:spaeter', type: 'abenteuer', parentId: 'kampagne:dsa5', system: 'dsa5', deleted: false, data: Abenteuer.parse({ name: 'Nachgeladen', system: 'dsa5' }) });
      return undefined as never;
    });
    const { view } = await openApp();
    await waitFor(() => expect(release).toBeDefined());
    await act(async () => {
      history.pushState(null, '', '#/abenteuer/abenteuer%3Aspaeter/logbuch?tab=chronik');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await view.findByRole('heading', { name: 'Abenteuer wird geladen' });
    expect(location.hash).toContain('spaeter/logbuch?tab=chronik');
    await act(async () => release());
    await view.findByRole('heading', { name: 'Logbuch' });
    expect((await view.findByRole('tab', { name: 'Kampagnen-Chronik' })).getAttribute('aria-selected')).toBe('true');
    expect(location.hash).toContain('spaeter/logbuch?tab=chronik');
  });

});
