import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Abenteuer, Nsc, type LibraryEntry, type SystemId } from '@wuerfelchronist/shared';
import { AppContext } from '../src/lib/app-context';
import { flushAutosaves } from '../src/lib/autosave';
import { activateAccountStore, type LocalStore } from '../src/lib/store';
import { AbenteuerView } from '../src/views/Abenteuer';

let db: LocalStore;
beforeEach(async () => { db = await activateAccountStore(`nsc-selection-${crypto.randomUUID()}`); });
afterEach(async () => {
  cleanup();
  await flushAutosaves(db);
  vi.restoreAllMocks();
  await db.delete();
  sessionStorage.clear();
});

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

function show(system: SystemId, beforeNavigation: () => Promise<void>) {
  function Workspace() {
    const [view, setView] = useState({ tab: 'nscs', item: 'nsc:old' });
    const [navigationPending, setNavigationPending] = useState(false);
    return <AppContext.Provider value={{
      user: { id: db.accountId!, username: 'pruefkonto', displayName: 'Spielleitung', isAdmin: false, locale: 'de' },
      locale: 'de', setLocale: vi.fn(), themeId: 'aventurien', setThemeId: vi.fn(),
      online: false, pending: 0, logout: vi.fn(), section: 'abenteuer',
      abenteuerId: 'adventure', abenteuerSystem: system, setAbenteuerId: vi.fn(), go: vi.fn(), view, navigationPending,
      setView: (patch) => {
        setNavigationPending(true);
        void beforeNavigation().then(() => {
          setView((current) => ({ tab: patch.tab ?? current.tab, item: patch.item ?? current.item }));
          setNavigationPending(false);
        });
      },
    }}><AbenteuerView /></AppContext.Provider>;
  }
  return render(<Workspace />);
}

it.each([
  ['dsa5', 'Grimwald', 'Wegelagerer'],
  ['dnd2024', 'Krasz', 'Goblin Boss'],
] as const)('legt einen %s-NSC an, ohne schnelle Eingaben und Bibliotheksauswahl dem alten NSC zuzuordnen', async (system, name, libraryName) => {
  await db.saveDoc({ id: 'adventure', type: 'abenteuer', parentId: null, system, deleted: false,
    data: Abenteuer.parse({ name: 'Am Stadttor', system }) });
  await db.saveDoc({ id: 'nsc:old', type: 'nsc', parentId: 'adventure', system, deleted: false,
    data: Nsc.parse({ name: 'Müller Jost', rolle: 'Müller' }) });
  const entry: LibraryEntry = { id: `${system}:bandit`, system, kind: 'nsc', name: libraryName,
    origin: 'manuell', data: system === 'dsa5' ? {
      eigenschaften: { MU: 12, KL: 10, IN: 12, CH: 10, FF: 12, GE: 13, KO: 13, KK: 12 },
      lep: 30, ini: '13+1W6', sk: 0, zk: 1, gs: 8,
    } : {}, tags: [], rulings: [], updatedAt: '2026-12-11' };
  await db.saveLibrary(entry);
  const navigation = deferred(), navigating = deferred();
  const view = show(system, async () => { navigating.resolve(); await navigation.promise; });
  await view.findByDisplayValue('Müller Jost');
  fireEvent.change(view.getByLabelText('Beschreibung'), { target: { value: 'Kennt den Weg zur Mühle.' } });

  // Keep the new record's persistence pending after the add button has returned.
  // The old editor must already be unavailable, including its library picker.
  const hold = deferred(), writing = deferred(), written = deferred();
  const save = db.saveDoc.bind(db);
  let delayed = false;
  const create = vi.spyOn(db, 'saveDoc').mockImplementation(async (doc) => {
    if (doc.type !== 'nsc' || doc.id === 'nsc:old' || delayed) return save(doc);
    delayed = true;
    writing.resolve();
    await hold.promise;
    try { return await save(doc); }
    finally { written.resolve(); }
  });
  try {
    fireEvent.click(view.getByRole('button', { name: '+ NSC anlegen' }));
    await writing.promise;
    expect(view.queryByLabelText('Name')).toBeNull();
    expect(view.queryByRole('searchbox', { name: 'Werte aus der Bibliothek' })).toBeNull();
    await act(async () => { hold.resolve(); await written.promise; });
    await navigating.promise;
    // The real router also awaits autosave before committing the new selection.
    expect(view.queryByLabelText('Name')).toBeNull();
    await act(async () => { navigation.resolve(); });

    await view.findByDisplayValue('Neuer NSC');
    fireEvent.change(view.getByLabelText('Name'), { target: { value: name } });
    fireEvent.change(view.getByLabelText('Rolle'), { target: { value: 'Anführer' } });
    fireEvent.change(view.getByLabelText('Beschreibung'), { target: { value: 'Bewacht den Durchgang.' } });
    const search = view.getByRole('searchbox', { name: 'Werte aus der Bibliothek' });
    expect(search.hasAttribute('aria-controls')).toBe(false);
    fireEvent.change(search, { target: { value: libraryName } });
    expect(search.getAttribute('aria-controls')).toBe(view.getByRole('listbox').id);
    await view.findByRole('option', { name: new RegExp(libraryName) });
    // Saving/sorting the NPC list must not remount its picker or erase the query.
    await act(async () => { await flushAutosaves(db); });
    expect((view.getByRole('searchbox', { name: 'Werte aus der Bibliothek' }) as HTMLInputElement).value).toBe(libraryName);
    fireEvent.click(within(view.getByRole('option', { name: new RegExp(libraryName) })).getByRole('button'));
    await act(async () => { await flushAutosaves(db); });
    await waitFor(() => expect(view.queryByRole('searchbox', { name: 'Werte aus der Bibliothek' })).toBeNull());

    const records = await db.docs.where('type').equals('nsc').toArray();
    expect(records).toHaveLength(2);
    expect(records.find((doc) => doc.id === 'nsc:old')?.data).toMatchObject({
      name: 'Müller Jost', rolle: 'Müller', beschreibung: 'Kennt den Weg zur Mühle.', libraryId: null,
    });
    expect(records.find((doc) => doc.id !== 'nsc:old')?.data).toMatchObject({
      name, rolle: 'Anführer', beschreibung: 'Bewacht den Durchgang.', libraryId: entry.id,
    });
  } finally {
    await act(async () => { hold.resolve(); navigation.resolve(); await written.promise; });
    create.mockRestore();
  }
});
