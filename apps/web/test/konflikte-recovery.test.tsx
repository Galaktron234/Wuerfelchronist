import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppContext, type AppState } from '../src/lib/app-context';
import { activateAccountStore, type LocalDoc, type LocalStore } from '../src/lib/store';
import { KonflikteKnopf } from '../src/views/Konflikte';

let db: LocalStore;
beforeEach(async () => { db = await activateAccountStore(`conflict-ui-${crypto.randomUUID()}`); });
afterEach(async () => { cleanup(); await db.delete(); });
const doc = (id: string, type: string, parentId: string | null = null): LocalDoc => ({
  id, type, parentId, system: 'dsa5', version: 0, deleted: false, dirty: 1,
  changedAt: '2026-12-10', data: { name: id },
});
const context: AppState = {
  user: { id: 'alice', username: 'alice', displayName: 'Alice', isAdmin: false, locale: 'de' },
  locale: 'de', setLocale: () => undefined, themeId: 'aventurien', setThemeId: () => undefined,
  online: true, pending: 1, logout: () => undefined, abenteuerId: null, abenteuerSystem: null,
  setAbenteuerId: () => undefined, section: 'uebersicht', go: () => undefined,
};
async function open() {
  render(<AppContext.Provider value={context}><KonflikteKnopf /></AppContext.Provider>);
  fireEvent.click(await screen.findByRole('button', { name: '1 Konflikt(e) lösen' }));
  await screen.findByRole('dialog', { name: 'Abgleich-Konflikte' });
}

describe('Sichtbare, verlustfreie Konfliktbehandlung', () => {
  it('bietet für eine verwaiste Szene eine echte Zielwahl statt erneutem blindem Upload', async () => {
    const scene = { ...doc('Meine Szene', 'szene', 'deleted'), data: { name: 'Meine Szene', text: 'Notizen bleiben erhalten' } };
    await db.docs.bulkPut([scene, { ...doc('deleted', 'abenteuer'), deleted: true }, doc('Neues Abenteuer', 'abenteuer'),
      { ...doc('Falsches System', 'abenteuer'), system: 'dnd2024' }]);
    await db.conflicts.put({ id: scene.id, local: scene, server: null, reason: 'parent', parent: { id: 'deleted', reason: 'geloescht' } });
    await open();
    expect(screen.queryByRole('button', { name: 'Meine behalten' })).toBeNull();
    const target = await screen.findByRole('combobox', { name: 'Neues Ziel' });
    await screen.findByRole('option', { name: 'Neues Abenteuer' });
    expect(screen.queryByRole('option', { name: 'Falsches System' })).toBeNull();
    expect((screen.getByRole('button', { name: 'Zuordnen und behalten' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(target, { target: { value: 'Neues Abenteuer' } });
    await act(async () => { await db.updateDoc(scene.id, (d) => ({ ...d, extra: 'Neuere Eingabe' })); });
    fireEvent.click(screen.getByRole('button', { name: 'Zuordnen und behalten' }));
    await waitFor(async () => expect(await db.conflicts.count()).toBe(0));
    expect((await db.docs.get(scene.id))?.parentId).toBe('Neues Abenteuer');
    expect((await db.docs.get(scene.id))?.data).toEqual({ name: 'Meine Szene', text: 'Notizen bleiben erhalten', extra: 'Neuere Eingabe' });
  });

  it('kann eine abgewiesene Elternlöschung zurücknehmen, ohne neue Kinder zu entfernen', async () => {
    const server = { ...doc('Abenteuer', 'abenteuer'), version: 1, dirty: 0 as const };
    const local = { ...server, deleted: true, dirty: 1 as const };
    await db.docs.bulkPut([local, doc('Neue Szene', 'szene', 'Abenteuer')]);
    await db.conflicts.put({ id: local.id, local, server, reason: 'parent', parent: { id: 'Neue Szene', reason: 'kinder' } });
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Löschung zurücknehmen' }));
    await waitFor(async () => expect(await db.conflicts.count()).toBe(0));
    expect((await db.docs.get(local.id))?.deleted).toBe(false);
    expect((await db.docs.get('Neue Szene'))?.deleted).toBe(false);
  });

  it('erklärt zu große Einträge und bietet Export, ohne fälschlich erfolgreichen Abgleich zu behaupten', async () => {
    const local = doc('Großer Eintrag', 'szene');
    await db.docs.put(local);
    await db.conflicts.put({ id: local.id, local, server: null, reason: 'groesse', bytes: 21 * 1024 * 1024 });
    await open();
    await screen.findByText(/größer als 20 MiB/);
    expect(screen.getByRole('button', { name: 'Lokalen Eintrag exportieren' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Server übernehmen' })).toBeNull();
    expect((await db.docs.get(local.id))?.dirty).toBe(1);
  });
});
