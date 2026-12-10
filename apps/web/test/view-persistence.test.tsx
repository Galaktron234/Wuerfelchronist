import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Abenteuer, Begegnung, Nsc, Sitzung, dnd2024, type LibraryEntry } from '@wuerfelchronist/shared';
import { AppContext, type AppState } from '../src/lib/app-context';
import { activateAccountStore, LocalStore } from '../src/lib/store';
import { AbenteuerView } from '../src/views/Abenteuer';
import { BegegnungenView } from '../src/views/Begegnungen';
import { HeroesView } from '../src/views/Heroes';
import { LibraryView } from '../src/views/Library';
import { LogbuchView } from '../src/views/Logbuch';

let db: LocalStore;
beforeEach(async () => {
  db = await activateAccountStore(`views-${crypto.randomUUID()}`);
  await db.saveDoc({ id: 'adventure', parentId: null, type: 'abenteuer', system: 'dnd2024', deleted: false, data: Abenteuer.parse({ name: 'An der Nordstraße', system: 'dnd2024' }) });
});
afterEach(async () => { cleanup(); await db.delete(); localStorage.clear(); });

function show(node: React.ReactNode, view: { tab?: string; item?: string }, setView = vi.fn()) {
  return render(<AppContext.Provider value={{
    user: { id: db.accountId!, displayName: 'SL' }, locale: 'de', online: false,
    abenteuerId: 'adventure', abenteuerSystem: 'dnd2024', setAbenteuerId: vi.fn(), go: vi.fn(), view, setView,
  } as unknown as AppState}>{node}</AppContext.Provider>);
}

describe('Wiederhergestellte Unteransichten', () => {
  it('öffnet den gewünschten Abenteuerreiter und NSC auch nach erneutem Mount', async () => {
    for (const [id, name] of [['a', 'Alrike'], ['b', 'Borin']] as const) {
      await db.saveDoc({ id, type: 'nsc', parentId: 'adventure', system: 'dnd2024', deleted: false, data: Nsc.parse({ name }) });
    }
    const route = { tab: 'nscs', item: 'b' };
    const view = show(<AbenteuerView />, route);
    await waitFor(() => expect((view.getByLabelText('Name') as HTMLInputElement).value).toBe('Borin'));
    expect(view.getByRole('tab', { name: 'NSCs' }).getAttribute('aria-selected')).toBe('true');
    view.unmount();
    const reloaded = show(<AbenteuerView />, route);
    await waitFor(() => expect((reloaded.getByLabelText('Name') as HTMLInputElement).value).toBe('Borin'));
  });

  it('ersetzt ein fehlendes URL-Ziel nicht durch einen anderen bearbeitbaren Eintrag', async () => {
    await db.saveDoc({ id: 'available', type: 'begegnung', parentId: 'adventure', system: 'dnd2024', deleted: false, data: Begegnung.parse({ name: 'Straßenwache' }) });
    const setView = vi.fn();
    const view = show(<BegegnungenView />, { item: 'deleted' }, setView);
    await view.findByRole('button', { name: 'Straßenwache' });
    expect(view.queryByLabelText('Name')).toBeNull();
    expect((await view.findByRole('status')).textContent).toContain('ausgewählte Eintrag');
    expect(setView).not.toHaveBeenCalled();
    fireEvent.click(view.getByRole('button', { name: 'Straßenwache' }));
    expect(setView).toHaveBeenCalledWith({ item: 'available' }, { replace: false });
  });

  it('stellt Kategorie und Bibliothekseintrag wieder her, setzt aber die Suche zurück', async () => {
    const entry: LibraryEntry = { id: 'dnd2024:light', system: 'dnd2024', kind: 'zauber', name: 'Licht', origin: 'manuell', data: { beschreibung: 'Die Spitze des Stabes leuchtet.' }, tags: [], rulings: [], updatedAt: '2026-12-10' };
    await db.saveLibrary(entry);
    const route = { tab: 'zauber', item: entry.id };
    const view = show(<LibraryView system="dnd2024" />, route);
    await view.findByRole('heading', { name: 'Licht' });
    expect((view.getByLabelText('Kategorie') as HTMLSelectElement).value).toBe('zauber');
    fireEvent.change(view.getByRole('searchbox'), { target: { value: 'Unpassender Suchbegriff' } });
    expect(view.queryByRole('button', { name: 'Licht' })).toBeNull();
    view.unmount();
    const reloaded = show(<LibraryView system="dnd2024" />, route);
    await reloaded.findByRole('heading', { name: 'Licht' });
    expect((reloaded.getByRole('searchbox') as HTMLInputElement).value).toBe('');
    expect((reloaded.getByLabelText('Kategorie') as HTMLSelectElement).value).toBe('zauber');
  });

  it('meldet einen fehlenden Bibliotheks-Direktlink ohne endlosen Ladezustand', async () => {
    const view = show(<LibraryView system="dnd2024" />, { tab: 'zauber', item: 'deleted' });
    await view.findByText(/Dieser Eintrag ist nicht verfügbar/);
    expect(view.queryByText('Eintrag wird geladen …')).toBeNull();
  });

  it('zeigt den angeforderten Charakter statt den alphabetisch ersten', async () => {
    for (const [id, name] of [['held:a', 'Alrike'], ['held:b', 'Borin']] as const) {
      await db.saveDoc({ id, type: 'held', parentId: null, system: 'dnd2024', deleted: false, data: { held: dnd2024.neuerDndHeld(name) } });
    }
    const view = show(<HeroesView system="dnd2024" />, { item: 'held:b' });
    await view.findByRole('article', { name: 'Borin' });
    expect(view.queryByRole('article', { name: 'Alrike' })).toBeNull();
    expect((view.getByLabelText('Name') as HTMLInputElement).value).toBe('Borin');
  });

  it('öffnet den gewählten Spielabend statt den neuesten', async () => {
    for (const [id, titel, date] of [['old', 'Die Fähre', '2026-12-01'], ['new', 'Das Tor', '2026-12-08']] as const) {
      await db.saveDoc({ id, type: 'sitzung', parentId: 'adventure', system: 'dnd2024', deleted: false, data: Sitzung.parse({ titel, start: `${date}T18:00:00Z`, ende: `${date}T21:00:00Z` }) });
    }
    const view = show(<LogbuchView />, { tab: 'sitzungen', item: 'old' });
    await waitFor(() => expect((view.getByLabelText('Titel des Spielabends') as HTMLInputElement).value).toBe('Die Fähre'));
    expect(view.getByRole('tab', { name: 'Spielabende' }).getAttribute('aria-selected')).toBe('true');
  });

  it.each(['gelöscht', 'entfernt'] as const)('behält einen Logbuchentwurf, wenn der Spielabend während des Eintragens %s wird', async (mode) => {
    const session = await db.saveDoc({ id: 'sitzung:faehre', type: 'sitzung', parentId: 'adventure', system: 'dnd2024', deleted: false,
      data: Sitzung.parse({ titel: 'Die Fähre', start: '2026-12-01T18:00:00Z', ende: '2026-12-01T21:00:00Z' }) });
    const view = show(<LogbuchView />, { tab: 'sitzungen', item: session.id });
    const input = await view.findByLabelText('Eintrag hinzufügen');
    const text = 'Alrike hat den Fährmann bezahlt.';
    fireEvent.change(input, { target: { value: text } });

    // A second real connection deletes the session while this tab still shows
    // its form. The pending insert waits for that transaction to commit.
    const otherTab = new LocalStore(db.name, db.accountId);
    await otherTab.open();
    let release!: () => void, ready!: () => void;
    const hold = new Promise<void>((resolve) => { release = resolve; });
    const started = new Promise<void>((resolve) => { ready = resolve; });
    const deletion = otherTab.transaction('rw', otherTab.docs, async () => {
      if (mode === 'gelöscht') await otherTab.docs.update(session.id, { deleted: true });
      else await otherTab.docs.delete(session.id);
      ready();
      await Dexie.waitFor(hold);
    });
    try {
      await started;
      await act(async () => { fireEvent.submit(input.closest('form')!); });
      await act(async () => {
        release();
        await deletion;
        // Queued after the form's transaction: its save has now settled.
        await db.transaction('r', db.docs, () => db.docs.get(session.id));
      });
      await view.findByText(/Noch kein Spielabend/);
      expect(await db.docs.get(session.id)).toEqual(mode === 'gelöscht' ? { ...session, deleted: true } : undefined);

      // When the session is restored, the unsaved entry must still be editable
      // and only disappear after a genuinely successful save.
      await act(async () => { await db.saveDoc(session); });
      const restored = await view.findByLabelText('Eintrag hinzufügen');
      expect((restored as HTMLInputElement).value).toBe(text);
      fireEvent.submit(restored.closest('form')!);
      await waitFor(async () => expect((await db.docs.get(session.id))?.data.ereignisse).toEqual([
        { zeit: '2026-12-01T21:00:00Z', art: 'notiz', text },
      ]));
      await waitFor(() => expect((view.getByLabelText('Eintrag hinzufügen') as HTMLInputElement).value).toBe(''));
    } finally { release(); await deletion; otherTab.close(); }
  });
});
