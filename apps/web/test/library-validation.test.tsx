import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeLibraryEntry, type LibraryEntry } from '@wuerfelchronist/shared';
import { AppContext, type AppState } from '../src/lib/app-context';
import { activateAccountStore, type LocalStore } from '../src/lib/store';
import { backupEinspielen } from '../src/lib/austausch';
import { CheckBox, LibraryView } from '../src/views/Library';
import { WerteblockImport } from '../src/views/WerteblockImport';

const monster = { ac: 15, hp: 10, cr: 1, xp: 200, proficiencyBonus: 2, abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } };
const entry = (data: Record<string, unknown>): LibraryEntry => ({ id: 'dnd2024:eigen:test', system: 'dnd2024', kind: 'kreatur', name: 'Testmonster', origin: 'manuell', data, tags: [], rulings: [], updatedAt: '2026-12-10' });
const wrap = (node: React.ReactNode) => <AppContext.Provider value={{ user: { id: db?.accountId ?? 'read-only-test' }, locale: 'de', online: false, abenteuerSystem: 'dnd2024' } as AppState}>{node}</AppContext.Provider>;
let db: LocalStore | undefined;
async function setup() { db = await activateAccountStore(`library-validation-${crypto.randomUUID()}`); return db; }
afterEach(async () => { cleanup(); vi.unstubAllGlobals(); if (db) await db.delete(); db = undefined; });

describe('Bibliotheksdaten an der Speichergrenze', () => {
  it('ergänzt Standardwerte vor lokaler Speicherung und erhält eigene Zusatzfelder', async () => {
    const db = await setup();
    await db.saveLibrary(entry({ ...monster, eigeneNotiz: 'Bleibt erhalten' }));
    const saved = (await db.library.get(entry(monster).id))!;
    expect(saved.entry.data).toMatchObject({ ...monster, speed: {}, traits: [], eigeneNotiz: 'Bleibt erhalten' });
    expect(saved.dirty).toBe(1);
    const view = render(wrap(<LibraryView system="dnd2024" />));
    fireEvent.click(await view.findByRole('button', { name: 'Testmonster' }));
    expect(await view.findByText('Speed')).toBeDefined();
    expect(view.queryByRole('alert')).toBeNull();
  });

  it('weist falsche Struktur ab, bevor eine vorhandene lokale Version ersetzt wird', async () => {
    const db = await setup();
    await db.saveLibrary(entry(monster));
    const saved = await db.library.get(entry(monster).id);
    await expect(db.saveLibrary(entry({}))).rejects.toThrow();
    expect(await db.library.get(entry(monster).id)).toEqual(saved);
    expect(() => normalizeLibraryEntry(entry({ ...monster, speed: 'schnell' }))).toThrow();
  });

  it('bricht einen ungültigen Import atomar ab und behält vorhandene Dokumente', async () => {
    const db = await setup();
    await db.saveDoc({ id: 'scene', type: 'szene', system: 'dnd2024', parentId: null, deleted: false, data: { titel: 'Original' } });
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
    await expect(backupEinspielen({ format: 'wuerfelchronist', version: 1, art: 'backup', titel: 'Test', exportiertAm: '2026-12-10', docs: [{ id: 'scene', type: 'szene', system: 'dnd2024', parentId: null, data: { titel: 'Ersetzt' } }], bibliothek: [entry({})] }, true)).rejects.toThrow();
    expect((await db.docs.get('scene'))?.data.titel).toBe('Original');
    expect(await db.library.count()).toBe(0);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('zeigt bereits gespeicherte ungültige Einträge mit Originaldaten statt abzustürzen', async () => {
    const db = await setup();
    const bad = entry({ hp: 'kaputt' });
    await db.library.put({ id: bad.id, name: bad.name, system: bad.system, kind: bad.kind, entry: bad });
    const view = render(wrap(<LibraryView system="dnd2024" />));
    fireEvent.click(await view.findByRole('button', { name: 'Testmonster' }));
    expect((await view.findByRole('alert')).textContent).toContain('ungültige Werte');
    expect(view.getByText('Originaldaten')).toBeDefined();
    expect(view.getByText(/kaputt/)).toBeDefined();
    expect((await db.library.get(bad.id))?.entry).toEqual(bad);
  });

  it('kennzeichnet eine gescheiterte Prüfung ohne Einzelmeldungen nicht als geprüft', () => {
    const view = render(wrap(<CheckBox check={{ ok: false, issues: [], messages: [] }} />));
    expect(view.getByRole('alert').textContent).toContain('ungültige Werte');
    expect(view.queryByText('Geprüft')).toBeNull();
  });

  it('meldet einen abgelehnten Werteblock sichtbar und lässt denselben Entwurf erneut speichern', async () => {
    await setup();
    let status = 400;
    const check = { ok: true, issues: [], messages: [] };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(url.endsWith('/parse')
      ? { preview: entry(monster), recognized: ['hp'], unsure: [], check }
      : status === 200 ? { check } : { error: 'ungueltig' }), { status: url.endsWith('/parse') ? 200 : status })));
    const onSaved = vi.fn();
    const view = render(wrap(<WerteblockImport system="dnd2024" onSaved={onSaved} />));
    fireEvent.change(view.getByRole('textbox'), { target: { value: 'Testmonster\nHP 10' } });
    fireEvent.click(view.getByRole('button', { name: 'Werte erkennen' }));
    const save = await view.findByRole('button', { name: 'Speichern' });
    fireEvent.change(view.getByLabelText('Quelle (Buch oder Webseite)'), { target: { value: 'Eigene Quelle' } });
    fireEvent.click(save);
    expect((await view.findByRole('alert')).textContent).toContain('Nicht gespeichert');
    expect(onSaved).not.toHaveBeenCalled();
    expect((view.getByRole('textbox', { name: 'Kopierter Text aus Regelwiki, Regelwerk oder SRD' }) as HTMLTextAreaElement).value).toBe('Testmonster\nHP 10');
    status = 200;
    fireEvent.click(save);
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(view.queryByRole('alert')).toBeNull();
  });
});
