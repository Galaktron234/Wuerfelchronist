import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Dexie from 'dexie';
import { Abenteuer, Kaempfer, Kampf, Sitzung, Szene, type SystemId } from '@wuerfelchronist/shared';
import { AppContext, type AppState } from '../src/lib/app-context';
import { activateAccountStore, type LocalStore } from '../src/lib/store';
import { bestaetigeWurf, leseBestaetigteWuerfe, type BestaetigterWurf } from '../src/lib/wuerfel/wuerfe';
import type { WurfWert } from '../src/lib/wuerfel/werte';
import { SpieltischView } from '../src/views/Spieltisch';
import { dsaWerteEinsetzen, KameraWurfAuswahl, passendeWuerfel } from '../src/views/KameraWurfAuswahl';

const opened: LocalStore[] = [];
const account = async () => { const db = await activateAccountStore(crypto.randomUUID()); opened.push(db); return db; };
const context = { locale: 'de', abenteuerId: 'abenteuer:test', go: vi.fn() } as unknown as AppState;
afterEach(async () => { cleanup(); vi.restoreAllMocks(); for (const db of opened.splice(0)) await db.delete(); });

async function setup(system: SystemId = 'dsa5', kampf = false) {
  const db = await account();
  await db.saveDoc({ id: 'abenteuer:test', type: 'abenteuer', system, parentId: null, deleted: false, data: Abenteuer.parse({ name: 'Kameratest', system }) });
  const probe = system === 'dsa5'
    ? { id: 'probe:test', system, talentId: 'TAL_1', name: 'Klettern', probe: ['MU', 'GE', 'KK'], mod: 0 }
    : { id: 'probe:test', system, art: 'attribut', key: 'dex', attribut: 'dex', name: 'Geschicklichkeit', sg: 12 };
  await db.saveDoc({ id: 'szene:test', type: 'szene', system, parentId: 'abenteuer:test', deleted: false, data: Szene.parse({ titel: 'Prüfraum', proben: [probe] }) });
  await db.saveDoc({ id: 'sitzung:test', type: 'sitzung', system, parentId: 'abenteuer:test', deleted: false,
    data: Sitzung.parse({ start: new Date().toISOString(), aktuelleSzeneId: 'szene:test', kampf: kampf ? Kampf.parse({ phase: 'initiative', kaempfer: [Kaempfer.parse({ id: 'k:kara', name: 'Kara', seite: 'held', ref: null, ini: null, iniBasis: 12, lp: 30, lpMax: 30, ap: null, apMax: null, rs: 2 })] }) : null }) });
  return db;
}

const dice = (...werte: number[]): WurfWert[] => werte.map((wert) => ({ art: 'w20', wert }));
async function confirm(db: LocalStore, id: string, wuerfel: WurfWert[], overrides: Partial<BestaetigterWurf> = {}) {
  await bestaetigeWurf(db, { id, zeit: new Date().toISOString(), spieler: 'Mira', heldId: null, sitzungId: 'sitzung:test', wuerfel, ...overrides });
}
const game = () => render(<AppContext.Provider value={{ ...context, user: { id: opened.at(-1)!.accountId! } as AppState['user'] }}><SpieltischView /></AppContext.Provider>);
async function apply(view: ReturnType<typeof render>, usage: string, id: string, fuerKaempfer?: string) {
  const select = await view.findByLabelText(`Bestätigter Wurf · ${usage}`);
  await waitFor(() => expect(within(select).getByRole('option', { name: /Mira/ })).toBeDefined());
  fireEvent.change(select, { target: { value: id } });
  const box = select.closest('.kamera-wurf-auswahl')! as HTMLElement;
  if (fuerKaempfer) fireEvent.click(within(box).getByLabelText(`Wurf von Mira bewusst für ${fuerKaempfer} verwenden`));
  fireEvent.click(within(box).getByRole('button', { name: 'Werte übernehmen' }));
}
const value = (view: ReturnType<typeof render>, label: string) => (view.getByLabelText(label) as HTMLInputElement).value;

describe('Bestätigte Kamerawürfe am Spieltisch', () => {
  it('behält Lesemodus und die Schnellnotiz per N bei eingeklappten Werkzeugen erreichbar', async () => {
    const db = await setup();
    await db.updateDoc('szene:test', (data) => ({ ...data, vorlesetext: 'Die schwere Eichentür steht offen.' }));
    const view = game();
    fireEvent.click(await view.findByRole('button', { name: 'Lesemodus' }));
    const dialog = view.getByRole('dialog', { name: 'Lesemodus' });
    expect(within(dialog).getByText('Die schwere Eichentür steht offen.')).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Schließen' }));
    expect(view.queryByRole('dialog', { name: 'Lesemodus' })).toBeNull();

    const summary = view.getByText('Spontane Szene', { selector: 'summary' });
    expect((summary.parentElement as HTMLDetailsElement).open).toBe(false);
    fireEvent.keyDown(window, { key: 'n' });
    const note = view.getByLabelText('Schnellnotiz (N)');
    expect(document.activeElement).toBe(note);
    fireEvent.change(note, { target: { value: 'Die Gruppe geht hinein.' } });
    fireEvent.click(view.getByRole('button', { name: 'Notieren' }));
    await waitFor(async () => {
      const session = (await db.docs.get('sitzung:test'))!.data as unknown as Sitzung;
      expect(session.ereignisse.some((event) => event.art === 'notiz' && event.text === 'Die Gruppe geht hinein.')).toBe(true);
    });
  });

  it('wendet einen Treffer auf eine unmittelbar zuvor eingegebene TP-Korrektur an', async () => {
    const db = await setup('dnd2024', true);
    const view = game();
    fireEvent.click(await view.findByRole('button', { name: 'Kara' }));
    fireEvent.click(view.getByText('Werte', { selector: 'summary' }));
    fireEvent.change(view.getByLabelText('Schaden Kara'), { target: { value: '5' } });
    act(() => {
      fireEvent.change(view.getByLabelText('TP aktuell Kara'), { target: { value: '10' } });
      fireEvent.click(view.getByRole('button', { name: 'Treffer' }));
      fireEvent.click(view.getByRole('button', { name: 'Treffer' }));
    });
    await waitFor(async () => {
      const s = (await db.docs.get('sitzung:test'))!.data as unknown as Sitzung;
      expect(s.kampf!.kaempfer[0]!.lp).toBe(5);
      expect(s.ereignisse.filter((e) => e.art === 'schaden')).toHaveLength(1);
    });
    await waitFor(() => expect(value(view, 'Schaden Kara')).toBe(''));
    expect(view.getByText('−5')).toBeDefined();
  });

  it('behält bei einem Speicherfehler den Schaden und zeigt keine erfolgreiche Trefferbestätigung', async () => {
    const db = await setup('dnd2024', true);
    const view = game();
    fireEvent.click(await view.findByRole('button', { name: 'Kara' }));
    fireEvent.change(view.getByLabelText('Schaden Kara'), { target: { value: '5' } });
    vi.spyOn(db.docs, 'put').mockRejectedValueOnce(new Error('Speicher voll'));
    fireEvent.click(view.getByRole('button', { name: 'Treffer' }));
    await view.findByRole('alert');
    expect(view.getByText('Speicher voll')).toBeDefined();
    expect(value(view, 'Schaden Kara')).toBe('5');
    expect(view.queryByText('−5')).toBeNull();
    const s = (await db.docs.get('sitzung:test'))!.data as unknown as Sitzung;
    expect(s.kampf!.kaempfer[0]!.lp).toBe(30);
    expect(s.ereignisse.some((e) => e.art === 'schaden')).toBe(false);
  });

  it('füllt DSA-Wurffelder in Bildreihenfolge und erhält vorhandene Werte', async () => {
    const db = await setup();
    await confirm(db, 'wurf:dsa', dice(9, 3));
    const view = game();
    fireEvent.click(await view.findByRole('button', { name: /Klettern · MU\/GE\/KK/ }));
    fireEvent.change(view.getByLabelText('Wurf 1 (MU)'), { target: { value: '7' } });
    fireEvent.click(view.getByRole('button', { name: /Kamerawurf · Klettern/ }));
    await apply(view, 'Klettern · 3W20', 'wurf:dsa');
    await waitFor(() => expect(value(view, 'Wurf 2 (GE)')).toBe('9'));
    expect(value(view, 'Wurf 1 (MU)')).toBe('7');
    expect(value(view, 'Wurf 3 (KK)')).toBe('3');
    expect((await leseBestaetigteWuerfe(db))[0]!.verwendet).toBe(true);
    expect(dsaWerteEinsetzen(['', '8', ''], dice(5, 2))).toEqual(['5', '8', '2']);
    expect(() => dsaWerteEinsetzen(['7', '', ''], dice(1, 2, 3))).toThrow();
  });

  it.each([['vorteil', 'Vorteil', 'Gesamt 17 · Erfolg'], ['nachteil', 'Nachteil', 'Gesamt 4 · Misserfolg']] as const)
    ('wertet D&D %s mit zwei unveränderten W20 aus', async (mode, label, expected) => {
      const db = await setup('dnd2024');
      await confirm(db, 'wurf:dnd', dice(4, 17));
      const view = game();
      fireEvent.click(await view.findByRole('button', { name: /Geschicklichkeit · DEX/ }));
      fireEvent.change(view.getByLabelText('Würfe'), { target: { value: mode } });
      fireEvent.click(view.getByRole('button', { name: /Kamerawurf · Geschicklichkeit/ }));
      await apply(view, `Geschicklichkeit · ${label}`, 'wurf:dnd');
      await waitFor(() => expect(value(view, 'Wurf 1')).toBe('4'));
      expect(value(view, 'Wurf 2')).toBe('17');
      expect(view.getByText(expected)).toBeDefined();
    });

  it('weist falsche Würfelzahl zurück, bevor ein Wurf verbraucht wird', async () => {
    const db = await setup('dnd2024');
    await confirm(db, 'wurf:two', dice(4, 17));
    const view = game();
    fireEvent.click(await view.findByRole('button', { name: /Geschicklichkeit · DEX/ }));
    fireEvent.click(view.getByRole('button', { name: /Kamerawurf · Geschicklichkeit/ }));
    await apply(view, 'Geschicklichkeit · normal', 'wurf:two');
    expect(view.getByText('Für normal werden genau 1 W20 benötigt.')).toBeDefined();
    expect(value(view, 'Wurf 1')).toBe('');
    expect((await leseBestaetigteWuerfe(db))[0]!.verwendet).toBe(false);
  });

  it('übernimmt Initiative und gemischten Schaden mit Modifikator, ohne automatisch zu treffen', async () => {
    const db = await setup('dsa5', true);
    await confirm(db, 'wurf:ini', [{ art: 'w6', wert: 4 }]);
    const view = game();
    fireEvent.click(await view.findByRole('button', { name: 'Kara' }));
    fireEvent.click(view.getByRole('button', { name: /Kamerawurf · INI Kara/ }));
    await apply(view, 'INI Kara', 'wurf:ini', 'Kara');
    await waitFor(() => expect(value(view, 'INI Kara')).toBe('16'));

    await act(async () => { await confirm(db, 'wurf:schaden', [{ art: 'w4', wert: 3 }, { art: 'w8', wert: 7 }, { art: 'w12', wert: 11 }]); });
    fireEvent.change(view.getByLabelText('Schadensmodifikator Kara'), { target: { value: '2' } });
    fireEvent.click(view.getByRole('button', { name: /Kamerawurf · TP Kara/ }));
    await apply(view, 'TP Kara', 'wurf:schaden');
    await waitFor(() => expect(value(view, 'TP Kara')).toBe('23'));
    expect(((await db.docs.get('sitzung:test'))!.data as unknown as Sitzung).kampf!.kaempfer[0]!.lp).toBe(30);
    fireEvent.click(view.getByRole('button', { name: 'Treffer' }));
    await waitFor(async () => expect(((await db.docs.get('sitzung:test'))!.data as unknown as Sitzung).kampf!.kaempfer[0]!.lp).toBe(9));
    fireEvent.change(view.getByLabelText('Schadensmodifikator Kara'), { target: { value: '3' } });
    expect(value(view, 'TP Kara')).toBe('');
  });

  it('wertet einen D&D-Angriff mit Vorteil aus und protokolliert ohne automatischen Schaden', async () => {
    const db = await setup('dnd2024', true);
    await confirm(db, 'wurf:attack', dice(3, 18));
    const view = game();
    fireEvent.click(await view.findByRole('button', { name: 'Kara' }));
    fireEvent.click(view.getByRole('button', { name: 'Angriff Kara' }));
    fireEvent.change(view.getByLabelText('Ziel-RK Kara'), { target: { value: '16' } });
    fireEvent.change(view.getByLabelText('Angriffsmodifikator Kara'), { target: { value: '4' } });
    fireEvent.change(view.getByLabelText('Angriffswürfe Kara'), { target: { value: 'vorteil' } });
    fireEvent.click(view.getByRole('button', { name: /Kamerawurf · Angriff Kara/ }));
    await apply(view, 'Angriff Kara · vorteil', 'wurf:attack', 'Kara');
    await view.findByText('22 vs. RK 16 · Treffer');
    fireEvent.click(view.getByRole('button', { name: 'Angriff protokollieren' }));
    await waitFor(async () => {
      const s = (await db.docs.get('sitzung:test'))!.data as unknown as Sitzung;
      expect(s.ereignisse.some((e) => e.art === 'probe' && e.text.includes('22 vs. RK 16'))).toBe(true);
      expect(s.kampf!.kaempfer[0]!.lp).toBe(30);
    });
  });

  it('verlangt eine bewusste Freigabe fremder Spieler und zeigt keine Würfe anderer Sitzungen', async () => {
    const db = await setup();
    await db.saveDoc({ id: 'held:mira', type: 'held', system: 'dsa5', parentId: null, deleted: false, data: { name: 'Mira' } });
    await db.saveDoc({ id: 'sitzung:fremd', type: 'sitzung', system: 'dsa5', parentId: 'abenteuer:test', deleted: false, data: Sitzung.parse({ start: new Date().toISOString() }) });
    await confirm(db, 'wurf:fremd', dice(12));
    await confirm(db, 'wurf:andere-sitzung', dice(16), { sitzungId: 'sitzung:fremd' });
    const onUse = vi.fn();
    const view = render(<AppContext.Provider value={context}><KameraWurfAuswahl db={db} sitzungId="sitzung:test" verwendung="Probe Mira" heldId="held:mira" heldName="Mira" pruefen={(w) => passendeWuerfel(w, 'w20', 1) ? null : 'Falsch'} onUse={onUse} /></AppContext.Provider>);
    fireEvent.click(view.getByRole('button', { name: /Kamerawurf/ }));
    expect(view.queryByLabelText('Bestätigter Wurf · Probe Mira')).toBeNull();
    fireEvent.click(view.getByLabelText('Auch Würfe anderer oder nicht zugeordneter Spieler zeigen'));
    const select = await view.findByLabelText('Bestätigter Wurf · Probe Mira');
    expect(within(select).getAllByRole('option')).toHaveLength(2);
    fireEvent.change(select, { target: { value: 'wurf:fremd' } });
    const applyButton = view.getByRole('button', { name: 'Werte übernehmen' }) as HTMLButtonElement;
    expect(applyButton.disabled).toBe(true);
    fireEvent.click(view.getByLabelText('Wurf von Mira bewusst für Mira verwenden'));
    fireEvent.click(applyButton);
    await waitFor(() => expect(onUse).toHaveBeenCalledOnce());
    await waitFor(() => expect(view.queryByLabelText('Bestätigter Wurf · Probe Mira')).toBeNull());
    expect((await leseBestaetigteWuerfe(db)).find((w) => w.id === 'wurf:andere-sitzung')!.verwendet).toBe(false);
  });

  it('ersetzt vorhandene D&D-Eingaben erst nach ausdrücklicher Freigabe', async () => {
    const db = await setup('dnd2024');
    await confirm(db, 'wurf:ersatz', dice(15));
    const view = game();
    fireEvent.click(await view.findByRole('button', { name: /Geschicklichkeit · DEX/ }));
    fireEvent.change(view.getByLabelText('Wurf 1'), { target: { value: '8' } });
    fireEvent.click(view.getByRole('button', { name: /Kamerawurf · Geschicklichkeit/ }));
    await apply(view, 'Geschicklichkeit · normal', 'wurf:ersatz');
    expect(value(view, 'Wurf 1')).toBe('8');
    expect((await leseBestaetigteWuerfe(db))[0]!.verwendet).toBe(false);
    fireEvent.click(view.getByLabelText('Vorhandene Eingaben ersetzen'));
    fireEvent.click(view.getByRole('button', { name: 'Werte übernehmen' }));
    await waitFor(() => expect(value(view, 'Wurf 1')).toBe('15'));
    await waitFor(() => expect(view.queryByLabelText('Bestätigter Wurf · Geschicklichkeit · normal')).toBeNull());
  });

  it('verwirft einen unpassenden Vorschlag erst nach Nachfrage und erhält das Logbuch', async () => {
    const db = await setup('dnd2024');
    await confirm(db, 'wurf:weg', [{ art: 'w6', wert: 5 }]);
    const view = game();
    fireEvent.click(await view.findByRole('button', { name: /Geschicklichkeit · DEX/ }));
    fireEvent.click(view.getByRole('button', { name: /Kamerawurf · Geschicklichkeit/ }));
    await apply(view, 'Geschicklichkeit · normal', 'wurf:weg');
    fireEvent.click(view.getByRole('button', { name: 'Wurf verwerfen' }));
    expect((await leseBestaetigteWuerfe(db))[0]!.verwendet).toBe(false);
    fireEvent.click(view.getByRole('button', { name: 'Wurf verwerfen' }));
    await view.findByText('Wurf verworfen. Sein Eintrag im Spielprotokoll bleibt erhalten.');
    expect((await leseBestaetigteWuerfe(db))[0]!.verwendung).toBe('verworfen');
    expect(value(view, 'Wurf 1')).toBe('');
    expect(((await db.docs.get('sitzung:test'))!.data as unknown as Sitzung).ereignisse.filter((e) => e.art === 'wurf')).toHaveLength(1);
  });

  it('übernimmt aus dem gebundenen Kontospeicher auch bei einem späteren globalen Kontowechsel', async () => {
    const db = await setup();
    await confirm(db, 'wurf:konto', dice(11));
    const onUse = vi.fn();
    const view = render(<AppContext.Provider value={context}><KameraWurfAuswahl sitzungId="sitzung:test" verwendung="Kontoprobe" pruefen={() => null} onUse={onUse} /></AppContext.Provider>);
    fireEvent.click(view.getByRole('button', { name: /Kamerawurf/ }));
    const select = await view.findByLabelText('Bestätigter Wurf · Kontoprobe');
    fireEvent.change(select, { target: { value: 'wurf:konto' } });
    const other = await account();
    fireEvent.click(view.getByRole('button', { name: 'Werte übernehmen' }));
    await waitFor(() => expect(onUse).toHaveBeenCalledOnce());
    expect((await leseBestaetigteWuerfe(db))[0]!.verwendet).toBe(true);
    expect(await leseBestaetigteWuerfe(other)).toEqual([]);
    expect(await other.docs.get('sitzung:test')).toBeUndefined();
  });

  it.each(['Initiative', 'Warteschlange'])('rollt eine fehlgeschlagene Speicherung der %s vollständig zurück und erlaubt erneute Übernahme', async (ziel) => {
    const db = await setup('dsa5', true);
    await confirm(db, 'wurf:ini-fehler', [{ art: 'w6', wert: 4 }]);
    const view = game();
    fireEvent.click(await view.findByRole('button', { name: 'Kara' }));
    fireEvent.click(view.getByRole('button', { name: /Kamerawurf · INI Kara/ }));
    const speichern = ziel === 'Initiative'
      ? vi.spyOn(db, 'saveDoc').mockRejectedValueOnce(new Error('Speicherfehler bei Initiative'))
      : vi.spyOn(db, 'setMeta').mockRejectedValueOnce(new Error('Speicherfehler bei Warteschlange'));
    await apply(view, 'INI Kara', 'wurf:ini-fehler', 'Kara');
    await view.findByText(`Speicherfehler bei ${ziel}`);
    expect((await leseBestaetigteWuerfe(db))[0]!.verwendet).toBe(false);
    const sitzung = (await db.docs.get('sitzung:test'))!.data as unknown as Sitzung;
    expect(sitzung.kampf!.kaempfer[0]!.ini).toBeNull();
    expect(sitzung.ereignisse.filter((e) => e.art === 'wurf')).toHaveLength(1);
    speichern.mockRestore();
    fireEvent.click(view.getByRole('button', { name: 'Werte übernehmen' }));
    await waitFor(() => expect(value(view, 'INI Kara')).toBe('16'));
    expect((await leseBestaetigteWuerfe(db))[0]!.verwendet).toBe(true);
    expect(((await db.docs.get('sitzung:test'))!.data as unknown as Sitzung).ereignisse.filter((e) => e.art === 'wurf')).toHaveLength(2);
  });

  it.each(['schließen', 'wechseln'])('verbraucht keinen Wurf, wenn das Ziel vor Transaktionsabschluss durch %s verschwindet', async (aktion) => {
    const db = await setup();
    await confirm(db, 'wurf:abbruch', dice(9));
    const onUse = vi.fn(), onBusyChange = vi.fn();
    const element = (verwendung: string) => <AppContext.Provider value={context}><KameraWurfAuswahl db={db} sitzungId="sitzung:test" verwendung={verwendung} pruefen={() => null} onUse={onUse} onBusyChange={onBusyChange} /></AppContext.Provider>;
    const view = render(element('Erste Probe'));
    fireEvent.click(view.getByRole('button', { name: /Kamerawurf/ }));
    let fertig = false;
    let geschrieben!: () => void;
    const erreicht = new Promise<void>((resolve) => { geschrieben = resolve; });
    const original = db.setMeta.bind(db);
    vi.spyOn(db, 'setMeta').mockImplementationOnce(async (key, val) => {
      await original(key, val);
      geschrieben();
      // Die echte Transaktion bleibt offen, nachdem Log und Verbrauch bereits geschrieben wurden.
      while (!fertig) await db.meta.get('test:warte-auf-zielwechsel');
    });
    await apply(view, 'Erste Probe', 'wurf:abbruch');
    await erreicht;
    if (aktion === 'schließen') view.unmount();
    else view.rerender(element('Andere Probe'));
    fertig = true;
    await waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith(false));
    expect(onUse).not.toHaveBeenCalled();
    const snapshot = await Dexie.ignoreTransaction(async () => ({ wuerfe: await leseBestaetigteWuerfe(db), sitzung: (await db.docs.get('sitzung:test'))!.data as unknown as Sitzung }));
    expect(snapshot.wuerfe[0]!.verwendet).toBe(false);
    expect(snapshot.sitzung.ereignisse.filter((e) => e.art === 'wurf')).toHaveLength(1);
    if (aktion === 'wechseln') expect(view.getByText('Übernahme abgebrochen: Das Ziel wurde geschlossen oder geändert. Der Wurf bleibt verfügbar.')).toBeDefined();
  });
});
