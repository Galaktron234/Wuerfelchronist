import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activateAccountStore, type LocalStore } from '../src/lib/store';
import { applyRecoveredAutosave, discardRecoveredAutosave, failedAutosaves, flushAutosaves, queueAutosave, recoverableAutosaves, restoreAutosaves } from '../src/lib/autosave';
import { journalKey, journalPrefix, readJournal, receiptKey, type AutosaveJournal } from '../src/lib/autosave-journal';
import { SpeicherStatus } from '../src/views/SpeicherStatus';
import { AppContext, type AppState } from '../src/lib/app-context';

const opened: LocalStore[] = [];
async function setup() {
  const db = await activateAccountStore(`recovery-${crypto.randomUUID()}`);
  opened.push(db);
  const doc = await db.saveDoc({ id: 'editor', type: 'szene', system: 'dsa5', parentId: null, deleted: false, data: { titel: 'Alt', n: 0 } });
  return { db, doc };
}
function saveJournal(db: LocalStore, change: Partial<AutosaveJournal> = {}) {
  const entry: AutosaveJournal = { format: 1, id: 'editor', token: crypto.randomUUID(), sequence: 1, committed: 0,
    base: { titel: 'Alt', n: 0 }, draft: { titel: 'Entwurf', n: 0 }, ...change };
  const name = journalKey(db.name, entry.id, entry.token);
  const raw = JSON.stringify(entry);
  sessionStorage.setItem(name, raw);
  return { entry, name, raw };
}
beforeEach(() => sessionStorage.clear());
afterEach(async () => {
  cleanup(); vi.restoreAllMocks();
  for (const db of opened.splice(0)) {
    await flushAutosaves(db);
    for (const issue of recoverableAutosaves(db)) discardRecoveredAutosave(db, issue.key);
    await db.delete();
  }
  sessionStorage.clear();
});

describe('Durable editor journal', () => {
  it('checkpoints before returning from an input and recovers a copied tab without replaying an increment twice', async () => {
    const { db, doc } = await setup();
    queueAutosave(db, doc.id, doc.data, (data) => ({ ...data, n: Number(data.n) + 1 }), 60_000);
    const name = Object.keys(sessionStorage).find((key) => key.startsWith(journalPrefix(db.name)))!;
    const entry = readJournal(sessionStorage.getItem(name)!);
    expect(entry.draft.n).toBe(1);
    expect((await db.docs.get(doc.id))?.data.n).toBe(0);

    vi.resetModules();
    const copiedTab = await import('../src/lib/autosave');
    await Promise.all([copiedTab.restoreAutosaves(db), copiedTab.restoreAutosaves(db)]);
    expect((await db.docs.get(doc.id))?.data.n).toBe(1);
    // The original tab still has its functional change queued; the receipt must skip it.
    await flushAutosaves(db);
    expect((await db.docs.get(doc.id))?.data.n).toBe(1);
    expect(await db.getMeta(receiptKey(entry.token), 0)).toBe(1);
    expect(sessionStorage.getItem(name)).toBeNull();
  });

  it('recovers changes typed during an earlier commit and ignores an already committed stale checkpoint', async () => {
    const { db, doc } = await setup();
    const { entry, name, raw } = saveJournal(db, { sequence: 2, draft: { titel: 'Alt', n: 10 },
      inFlight: { sequence: 1, draft: { titel: 'Alt', n: 1 } } });
    await db.updateDoc(doc.id, (data) => ({ ...data, n: 1, remote: 'Behalten' }));
    await db.setMeta(receiptKey(entry.token), 1);
    await restoreAutosaves(db);
    expect((await db.docs.get(doc.id))?.data).toEqual({ titel: 'Alt', n: 10, remote: 'Behalten' });
    await db.updateDoc(doc.id, (data) => ({ ...data, n: 20 }));
    sessionStorage.setItem(name, raw); // crash/duplicated tab retained the old checkpoint
    await restoreAutosaves(db);
    expect((await db.docs.get(doc.id))?.data.n).toBe(20);
    expect(recoverableAutosaves(db)).toHaveLength(0);
  });

  it('merges disjoint fields but retains both versions of overlapping edits until explicit acceptance', async () => {
    const { db, doc } = await setup();
    saveJournal(db);
    await db.updateDoc(doc.id, (data) => ({ ...data, remote: 'Neues Feld' }));
    await restoreAutosaves(db);
    expect((await db.docs.get(doc.id))?.data).toEqual({ titel: 'Entwurf', n: 0, remote: 'Neues Feld' });

    const { name } = saveJournal(db, { draft: { titel: 'Anderer Entwurf', n: 0 } });
    await restoreAutosaves(db);
    expect((await db.docs.get(doc.id))?.data.titel).toBe('Entwurf');
    expect(recoverableAutosaves(db)[0]?.reason).toBe('overlap');
    const ui = render(<AppContext.Provider value={{ locale: 'de' } as AppState}><SpeicherStatus db={db} /></AppContext.Provider>);
    expect(within(ui.getByRole('alert')).getByText(/anderweitig geändert/)).toBeDefined();
    fireEvent.click(ui.getByText('Fassungen vergleichen'));
    expect(ui.getByRole('cell', { name: '"Anderer Entwurf"' })).toBeDefined();

    await db.updateDoc(doc.id, (data) => ({ ...data, titel: 'Noch neuer', n: 3 }));
    await act(async () => { expect(await applyRecoveredAutosave(db, name)).toBe(false); });
    expect((await db.docs.get(doc.id))?.data.titel).toBe('Noch neuer');
    await act(async () => { expect(await applyRecoveredAutosave(db, name)).toBe(true); });
    expect((await db.docs.get(doc.id))?.data).toEqual({ titel: 'Anderer Entwurf', n: 3, remote: 'Neues Feld' });
    expect(ui.queryByRole('alert')).toBeNull();
  });

  it('does not recreate deleted/missing documents, discard malformed data silently, or cross account boundaries', async () => {
    const { db, doc } = await setup();
    const deleted = saveJournal(db);
    const missing = saveJournal(db, { id: 'missing' });
    const malformed = `${journalPrefix(db.name)}invalid`;
    sessionStorage.setItem(malformed, '{broken');
    await db.saveDoc({ ...doc, deleted: true });
    const other = await setup();
    await restoreAutosaves(other.db);
    expect(recoverableAutosaves(other.db)).toHaveLength(0);
    await restoreAutosaves(db);
    expect(recoverableAutosaves(db).map((value) => value.reason).sort()).toEqual(['deleted', 'invalid', 'missing']);
    expect((await db.docs.get(doc.id))?.deleted).toBe(true);
    expect(await db.docs.get('missing')).toBeUndefined();
    expect(sessionStorage.getItem(deleted.name)).toBe(deleted.raw);
    discardRecoveredAutosave(db, malformed);
    expect(sessionStorage.getItem(malformed)).toBeNull();
    expect(sessionStorage.getItem(missing.name)).toBe(missing.raw);
  });

  it('shows a failed synchronous checkpoint and still saves the in-memory draft once storage works', async () => {
    const { db, doc } = await setup();
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError'); });
    queueAutosave(db, doc.id, doc.data, (data) => ({ ...data, titel: 'Im Arbeitsspeicher' }), 60_000);
    expect(failedAutosaves(db)).toBe(1);
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    storage.mockRestore();
    await flushAutosaves(db);
    expect((await db.docs.get(doc.id))?.data.titel).toBe('Im Arbeitsspeicher');
    expect(failedAutosaves(db)).toBe(0);
  });

  it('rolls back both document and receipt if the commit marker cannot be stored', async () => {
    const { db, doc } = await setup();
    queueAutosave(db, doc.id, doc.data, (data) => ({ ...data, n: Number(data.n) + 1 }), 60_000);
    const name = Object.keys(sessionStorage).find((key) => key.startsWith(journalPrefix(db.name)))!;
    const entry = readJournal(sessionStorage.getItem(name)!);
    vi.spyOn(db, 'setMeta').mockRejectedValueOnce(new Error('Receipt write failed'));
    await expect(flushAutosaves(db)).rejects.toThrow('Receipt write failed');
    expect((await db.docs.get(doc.id))?.data.n).toBe(0);
    expect(await db.getMeta(receiptKey(entry.token), 0)).toBe(0);
    expect(sessionStorage.getItem(name)).not.toBeNull();
    await flushAutosaves(db);
    expect((await db.docs.get(doc.id))?.data.n).toBe(1);
    expect(await db.getMeta(receiptKey(entry.token), 0)).toBe(1);
  });

  it('does not replace an unresolved server conflict with a recovery decision', async () => {
    const { db, doc } = await setup();
    const saved = saveJournal(db);
    await db.conflicts.put({ id: doc.id, local: doc, server: { ...doc, data: { titel: 'Server', n: 0 } }, reason: 'version' });
    await restoreAutosaves(db);
    expect(recoverableAutosaves(db)[0]?.reason).toBe('conflict');
    expect((await db.docs.get(doc.id))?.data.titel).toBe('Alt');
    expect((await db.conflicts.get(doc.id))?.server?.data.titel).toBe('Server');
    expect(sessionStorage.getItem(saved.name)).toBe(saved.raw);
  });
});
