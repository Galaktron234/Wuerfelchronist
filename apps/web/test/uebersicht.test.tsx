import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Abenteuer, AUSTAUSCH_FORMAT, AUSTAUSCH_VERSION, Kampagne, type Austausch, type SystemId } from '@wuerfelchronist/shared';
import { AppContext, type AppState } from '../src/lib/app-context';
import { activateAccountStore, type LocalStore } from '../src/lib/store';
import { abenteuerExportieren, abenteuerImportieren, dateiLesen } from '../src/lib/austausch';
import { Uebersicht } from '../src/views/Abenteuer';

vi.mock('../src/lib/austausch', async (original) => ({
  ...await original<typeof import('../src/lib/austausch')>(),
  abenteuerExportieren: vi.fn(),
  abenteuerImportieren: vi.fn(),
  dateiLesen: vi.fn(),
}));

let db: LocalStore;
beforeEach(async () => { db = await activateAccountStore(`uebersicht-${crypto.randomUUID()}`); });
afterEach(async () => { cleanup(); vi.resetAllMocks(); vi.unstubAllGlobals(); await db.delete(); });

function show(offen: string | null = null) {
  const onOpen = vi.fn(), go = vi.fn();
  const view = render(<AppContext.Provider value={{ user: { id: db.accountId! }, locale: 'de', abenteuerId: offen, setAbenteuerId: onOpen, go } as unknown as AppState}><Uebersicht /></AppContext.Provider>);
  return { ...view, onOpen, go };
}

async function campaign(id: string, name: string, system: SystemId = 'dsa5') {
  await db.saveDoc({ id, type: 'kampagne', parentId: null, system, deleted: false, data: Kampagne.parse({ name, system }) });
}

async function adventure(id: string, parentId: string, name: string) {
  await db.saveDoc({ id, type: 'abenteuer', parentId, system: 'dsa5', deleted: false, data: Abenteuer.parse({ name, system: 'dsa5' }) });
}

const sample: Austausch = {
  format: AUSTAUSCH_FORMAT, version: AUSTAUSCH_VERSION, art: 'abenteuer', titel: 'Wolfsfurt', exportiertAm: '2026-12-10T12:00:00Z', bibliothek: [],
  docs: [
    { id: 'sample-campaign', type: 'kampagne', system: 'dsa5', parentId: null, data: Kampagne.parse({ name: 'Wolfsfurt', system: 'dsa5' }) },
    { id: 'sample-adventure', type: 'abenteuer', system: 'dsa5', parentId: 'sample-campaign', data: Abenteuer.parse({ name: 'Wolfsfurt', system: 'dsa5' }) },
  ],
};

describe('Kampagnenregister', () => {
  it('öffnet die Kampagnenanlage bewusst, führt den Fokus und legt bei doppeltem Absenden nur einmal an', async () => {
    const view = show();
    const trigger = view.getByRole('button', { name: 'Neue Kampagne' });
    expect(view.queryByRole('textbox', { name: 'Neue Kampagne' })).toBeNull();
    fireEvent.click(trigger);
    const input = view.getByRole('textbox', { name: 'Neue Kampagne' });
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: 'Die Nordmark' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(view.queryByRole('textbox', { name: 'Neue Kampagne' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    expect((view.getByRole('textbox', { name: 'Neue Kampagne' }) as HTMLInputElement).value).toBe('Die Nordmark');
    fireEvent.change(view.getByLabelText('Regelsystem'), { target: { value: 'dnd2024' } });
    const form = view.getByRole('form', { name: 'Kampagne anlegen' });
    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    const region = await view.findByRole('region', { name: 'Die Nordmark' });
    await waitFor(() => expect(document.activeElement).toBe(within(region).getByRole('button', { name: 'Neues Abenteuer' })));
    const stored = await db.docs.where('type').equals('kampagne').toArray();
    expect(stored).toHaveLength(1);
    expect(stored[0]!.data).toMatchObject({ name: 'Die Nordmark', system: 'dnd2024' });
    expect(view.queryByRole('textbox', { name: 'Neue Kampagne' })).toBeNull();
  });

  it('öffnet nur das gewählte Abenteuerformular, bewahrt es bei Fehlern und startet das gespeicherte Abenteuer', async () => {
    await campaign('north', 'Nordmark', 'dnd2024');
    await campaign('south', 'Südmark');
    const view = show();
    const north = within(await view.findByRole('region', { name: 'Nordmark' }));
    const south = within(view.getByRole('region', { name: 'Südmark' }));
    expect(view.queryByRole('textbox', { name: 'Neues Abenteuer' })).toBeNull();
    const trigger = north.getByRole('button', { name: 'Neues Abenteuer' });
    fireEvent.click(trigger);
    const input = north.getByRole('textbox', { name: 'Neues Abenteuer' });
    expect(document.activeElement).toBe(input);
    expect(south.queryByRole('textbox', { name: 'Neues Abenteuer' })).toBeNull();
    fireEvent.change(input, { target: { value: 'Der letzte Pass' } });
    fireEvent.click(north.getByRole('button', { name: 'Abbrechen' }));
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    const save = vi.spyOn(db, 'saveDoc').mockRejectedValueOnce(new Error('Speicher voll'));
    fireEvent.submit(north.getByRole('form', { name: 'Abenteuer anlegen' }));
    expect((await north.findByRole('alert')).textContent).toBe('Speicher voll');
    expect((north.getByRole('textbox', { name: 'Neues Abenteuer' }) as HTMLInputElement).value).toBe('Der letzte Pass');
    expect(view.onOpen).not.toHaveBeenCalled();
    save.mockRestore();
    act(() => { fireEvent.submit(north.getByRole('form', { name: 'Abenteuer anlegen' })); fireEvent.submit(north.getByRole('form', { name: 'Abenteuer anlegen' })); });
    await waitFor(() => expect(view.onOpen).toHaveBeenCalledOnce());
    const [stored] = await db.docs.where('type').equals('abenteuer').toArray();
    expect(stored).toMatchObject({ id: view.onOpen.mock.calls[0]![0], parentId: 'north', system: 'dnd2024', data: { name: 'Der letzte Pass' } });
    expect(stored?.data.themeOverride).toBeUndefined();
    expect(stored?.data.themeId).toBeUndefined();
  });

  it('behält Öffnen und Exportieren in der Zeile und löscht eine Kampagne erst nach Bestätigung', async () => {
    await campaign('gareth', 'Gareth');
    await adventure('market', 'gareth', 'Der Marktplatz');
    const view = show();
    const region = within(await view.findByRole('region', { name: 'Gareth' }));
    fireEvent.click(region.getByRole('button', { name: 'Öffnen' }));
    expect(view.onOpen).toHaveBeenCalledWith('market');
    fireEvent.click(region.getByRole('button', { name: 'Exportieren' }));
    await waitFor(() => expect(abenteuerExportieren).toHaveBeenCalledWith('market'));
    fireEvent.click(region.getByText('Kampagne verwalten'));
    await waitFor(() => expect(region.getByRole('button', { name: 'Kampagne löschen' })).toBeDefined());
    fireEvent.click(region.getByRole('button', { name: 'Kampagne löschen' }));
    expect((await db.docs.get('gareth'))?.deleted).toBe(false);
    fireEvent.click(region.getByRole('button', { name: 'Kampagne löschen' }));
    await waitFor(() => expect(view.queryByRole('region', { name: 'Gareth' })).toBeNull());
    expect((await db.docs.get('gareth'))?.deleted).toBe(true);
    expect((await db.docs.get('market'))?.deleted).toBe(true);
  });

  it('behält Importdatei und Ziel nach einem Schreibfehler und ermöglicht den erneuten Import', async () => {
    await campaign('gareth', 'Gareth');
    vi.mocked(dateiLesen).mockResolvedValue(sample);
    vi.mocked(abenteuerImportieren).mockRejectedValueOnce(new Error('Import: Speicher voll')).mockResolvedValueOnce({ angelegt: 2, uebersprungen: 0, bibliothek: 0, bibliothekNurLokal: 0, abenteuerId: 'imported' });
    const view = show();
    await view.findByRole('region', { name: 'Gareth' });
    const importer = within(view.getByRole('region', { name: 'Abenteuer aus Datei importieren' }));
    fireEvent.change(importer.getByLabelText('Datei wählen (.wuerfelchronist.json)'), { target: { files: [new File(['{}'], 'abenteuer.json')] } });
    const target = await importer.findByLabelText('In Kampagne');
    expect(document.activeElement).toBe(target);
    fireEvent.change(target, { target: { value: 'gareth' } });
    const submit = importer.getByRole('button', { name: 'Importieren' });
    act(() => { fireEvent.click(submit); fireEvent.click(submit); });
    expect((await importer.findByRole('alert')).textContent).toBe('Import: Speicher voll');
    expect(abenteuerImportieren).toHaveBeenCalledTimes(1);
    expect((target as HTMLSelectElement).value).toBe('gareth');
    expect(importer.getByRole('heading', { name: 'Wolfsfurt' })).toBeDefined();
    expect(view.onOpen).not.toHaveBeenCalled();
    fireEvent.click(submit);
    await waitFor(() => expect(view.onOpen).toHaveBeenCalledWith('imported'));
    expect(abenteuerImportieren).toHaveBeenNthCalledWith(2, sample, 'gareth');
    expect(importer.queryByLabelText('In Kampagne')).toBeNull();
  });

  it('lädt Beispiele ohne doppelten Abruf und lässt die Vorschau zur Dateiauswahl zurückkehren', async () => {
    let respond!: (response: Response) => void;
    const request = vi.fn(() => new Promise<Response>((resolve) => { respond = resolve; }));
    vi.stubGlobal('fetch', request);
    vi.mocked(dateiLesen).mockResolvedValue(sample);
    const view = show();
    const importer = within(view.getByRole('region', { name: 'Abenteuer aus Datei importieren' }));
    const example = importer.getByRole('button', { name: 'DSA5: Der Spuk von Wolfsfurt' });
    act(() => { fireEvent.click(example); fireEvent.click(example); });
    expect(request).toHaveBeenCalledOnce();
    expect((importer.getByRole('button', { name: 'D&D 2024: Die Mine von Eschental' }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { respond(new Response('{}')); });
    await importer.findByRole('heading', { name: 'Wolfsfurt' });
    fireEvent.click(importer.getByRole('button', { name: 'Abbrechen' }));
    expect(importer.queryByLabelText('In Kampagne')).toBeNull();
    expect(document.activeElement).toBe(importer.getByLabelText('Datei wählen (.wuerfelchronist.json)'));
    expect(abenteuerImportieren).not.toHaveBeenCalled();
  });
});
