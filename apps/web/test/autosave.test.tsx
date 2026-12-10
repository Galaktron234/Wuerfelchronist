import { act, cleanup, fireEvent, render, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Dexie from 'dexie';
import { activateAccountStore, type LocalStore } from '../src/lib/store';
import { useAutosave } from '../src/lib/docs';
import { failedAutosaves, flushAutosaves, pendingAutosave, queueAutosave } from '../src/lib/autosave';
import { AppContext, type AppState } from '../src/lib/app-context';
import { SpeicherStatus } from '../src/views/SpeicherStatus';

const opened: LocalStore[] = [];
async function setup() {
  const db = await activateAccountStore(`autosave-${crypto.randomUUID()}`);
  opened.push(db);
  const doc = await db.saveDoc({ id: 'editor', type: 'szene', system: 'dsa5', parentId: null, deleted: false, data: { titel: 'Alt', n: 0 } });
  return { db, doc: { id: doc.id, doc, data: doc.data } };
}
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  for (const db of opened.splice(0)) { await flushAutosaves(db); await db.delete(); }
});

describe('Autosave bei Schreibfehlern', () => {
  it('behält Entwurf und Speicherstatus bis der fehlgeschlagene Schreibvorgang wiederholt wurde', async () => {
    const { db, doc } = await setup();
    const update = vi.spyOn(db, 'updateDoc').mockRejectedValueOnce(new DOMException('Disk full', 'QuotaExceededError'));
    const hook = renderHook(() => useAutosave(doc, 60_000));
    act(() => hook.result.current[1]((d) => ({ ...d, titel: 'Neu' })));
    await act(async () => { await expect(hook.result.current[3]()).rejects.toThrow('Disk full'); });
    expect(hook.result.current[0]?.titel).toBe('Neu');
    expect(hook.result.current[2]).toBe(true);
    expect((await db.docs.get(doc.id))?.data.titel).toBe('Alt');
    expect(failedAutosaves(db)).toBe(1);
    await act(async () => { await hook.result.current[3](); });
    expect((await db.docs.get(doc.id))?.data.titel).toBe('Neu');
    expect(hook.result.current[0]?.titel).toBe('Neu');
    expect(hook.result.current[2]).toBe(false);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('erhält Reihenfolge und zwischenzeitlich gespeicherte Felder, wenn während des Fehlers weiter editiert wird', async () => {
    const { db, doc } = await setup();
    let reject!: (reason: Error) => void;
    vi.spyOn(db, 'updateDoc').mockImplementationOnce(() => Dexie.waitFor(new Promise<void>((_resolve, fail) => { reject = fail; })));
    queueAutosave(db, doc.id, doc.data, (d) => ({ ...d, n: Number(d.n) + 1 }), 60_000);
    const writing = flushAutosaves(db);
    const failed = expect(writing).rejects.toThrow('quota');
    await waitFor(() => expect(reject).toBeTypeOf('function'));
    queueAutosave(db, doc.id, doc.data, (d) => ({ ...d, n: Number(d.n) * 10 }), 60_000);
    reject(new Error('quota'));
    await failed;
    await db.updateDoc(doc.id, (d) => ({ ...d, remote: 'Behalten' }));
    await flushAutosaves(db);
    expect((await db.docs.get(doc.id))?.data).toEqual({ titel: 'Alt', n: 10, remote: 'Behalten' });
    expect(pendingAutosave(db, doc.id)).toBeUndefined();
  });

  it('erhält fehlgeschlagene Entwürfe über Unmount und bietet einen sichtbaren erneuten Speicherversuch', async () => {
    const { db, doc } = await setup();
    const update = vi.spyOn(db, 'updateDoc').mockRejectedValue(new Error('quota'));
    const hook = renderHook(() => useAutosave(doc, 60_000));
    act(() => hook.result.current[1]((d) => ({ ...d, titel: 'Nicht verlieren' })));
    hook.unmount();
    await waitFor(() => expect(failedAutosaves(db)).toBe(1));
    const reopened = renderHook(() => useAutosave(doc, 60_000));
    expect(reopened.result.current[0]?.titel).toBe('Nicht verlieren');
    const ui = render(<AppContext.Provider value={{ locale: 'de' } as AppState}><SpeicherStatus db={db} /></AppContext.Provider>);
    expect(ui.getByRole('alert').textContent).toContain('nicht gespeichert');
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    update.mockRestore();
    fireEvent.click(ui.getByRole('button', { name: 'Erneut speichern' }));
    await waitFor(() => expect(ui.queryByRole('alert')).toBeNull());
    expect((await db.docs.get(doc.id))?.data.titel).toBe('Nicht verlieren');
    const savedUnload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(savedUnload);
    expect(savedUnload.defaultPrevented).toBe(false);
  });

  it('führt denselben nicht-idempotenten Entwurf bei überlappenden Flushes nur einmal aus', async () => {
    const { db, doc } = await setup();
    const update = db.updateDoc.bind(db);
    let release!: () => void;
    vi.spyOn(db, 'updateDoc').mockImplementationOnce(async (...args) => {
      await Dexie.waitFor(new Promise<void>((resolve) => { release = resolve; }));
      await update(...args);
    });
    queueAutosave(db, doc.id, doc.data, (d) => ({ ...d, n: Number(d.n) + 1 }), 60_000);
    const first = flushAutosaves(db), second = flushAutosaves(db);
    await waitFor(() => expect(release).toBeTypeOf('function'));
    release();
    await Promise.all([first, second]);
    expect((await db.docs.get(doc.id))?.data.n).toBe(1);
  });
});
