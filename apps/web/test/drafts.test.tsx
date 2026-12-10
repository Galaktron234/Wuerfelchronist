import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppContext, type AppState } from '../src/lib/app-context';
import { useDraft, useDraftSubmit } from '../src/lib/drafts';
import { DraftStatus } from '../src/views/DraftStatus';

const id = () => `draft-${crypto.randomUUID()}`;
const key = (accountId: string, scope: string) => `wuerfelchronist.draft.v1.${encodeURIComponent(accountId)}/${encodeURIComponent(scope)}`;
const context = (accountId: string) => ({ user: { id: accountId }, locale: 'de' } as AppState);

function Editor({ scope, save = async () => undefined }: { scope: string; save?(value: string): Promise<void> }) {
  const [value, setValue, clear] = useDraft(scope);
  const submit = useDraftSubmit();
  return <form aria-label="Notiz" onSubmit={(event) => {
    event.preventDefault();
    void submit.run(async () => { await save(value); clear(value); });
  }}>
    <label>Text<input value={value} onChange={(event) => setValue(event.target.value)} /></label>
    <button type="button" onClick={() => setValue((old) => `${old}!`)}>Ergänzen</button>
    <button type="submit" disabled={submit.busy}>Sichern</button>
    {submit.error && <p role="alert">{submit.error}</p>}
  </form>;
}
const tree = (accountId: string, scope: string, save?: (value: string) => Promise<void>) => <AppContext.Provider value={context(accountId)}><DraftStatus /><Editor scope={scope} save={save} /></AppContext.Provider>;

afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); sessionStorage.clear(); });

describe('Kontogebundene Entwürfe', () => {
  it('stellt gespeicherten Text vor der ersten Eingabe wieder her und sichert ohne Debounce', () => {
    const accountId = id(), scope = 'abenteuer:nord/notiz';
    localStorage.setItem(key(accountId, scope), JSON.stringify('Die Brücke ist gesperrt.'));
    const view = render(tree(accountId, scope));
    expect((view.getByLabelText('Text') as HTMLInputElement).value).toBe('Die Brücke ist gesperrt.');
    fireEvent.change(view.getByLabelText('Text'), { target: { value: 'Nur die Fähre fährt noch.' } });
    expect(JSON.parse(localStorage.getItem(key(accountId, scope))!)).toBe('Nur die Fähre fährt noch.');
    fireEvent.click(view.getByRole('button', { name: 'Ergänzen' }));
    expect(JSON.parse(localStorage.getItem(key(accountId, scope))!)).toBe('Nur die Fähre fährt noch.!');
    view.unmount();
    const reopened = render(tree(accountId, scope));
    expect((reopened.getByLabelText('Text') as HTMLInputElement).value).toBe('Nur die Fähre fährt noch.!');
  });

  it('trennt Konto und Dokument auch ohne Remount des Editors', () => {
    const a = id(), b = id();
    const view = render(tree(a, 'scene:a'));
    fireEvent.change(view.getByLabelText('Text'), { target: { value: 'Geheimnis A' } });
    view.rerender(tree(b, 'scene:a'));
    expect((view.getByLabelText('Text') as HTMLInputElement).value).toBe('');
    fireEvent.change(view.getByLabelText('Text'), { target: { value: 'Notiz B' } });
    view.rerender(tree(a, 'scene:b'));
    expect((view.getByLabelText('Text') as HTMLInputElement).value).toBe('');
    view.rerender(tree(a, 'scene:a'));
    expect((view.getByLabelText('Text') as HTMLInputElement).value).toBe('Geheimnis A');
  });

  it('zeigt auch bei überlappenden Konto-IDs keine fremden Konflikttexte', async () => {
    const a = id(), b = `${a}.weiter`;
    const view = render(tree(b, 'note'));
    fireEvent.change(view.getByLabelText('Text'), { target: { value: 'Privater Text B' } });
    localStorage.setItem(key(b, 'note'), JSON.stringify('Andere Fassung B'));
    fireEvent.change(view.getByLabelText('Text'), { target: { value: 'Privater Text B, ergänzt' } });
    await view.findByRole('alert');
    view.rerender(tree(a, 'note'));
    expect(view.queryByRole('alert')).toBeNull();
    expect(view.queryByDisplayValue('Privater Text B, ergänzt')).toBeNull();
    expect((view.getByLabelText('Text') as HTMLInputElement).value).toBe('');
  });

  it('behält fehlgeschlagene Eingaben und entfernt nur erfolgreich gespeicherten Text', async () => {
    const accountId = id();
    const save = vi.fn().mockRejectedValueOnce(new Error('Disk full')).mockResolvedValueOnce(undefined);
    const view = render(tree(accountId, 'note', save));
    fireEvent.change(view.getByLabelText('Text'), { target: { value: 'Nicht vergessen' } });
    fireEvent.submit(view.getByRole('form', { name: 'Notiz' }));
    expect((await view.findByRole('alert')).textContent).toContain('Entwurf bleibt erhalten');
    expect(JSON.parse(localStorage.getItem(key(accountId, 'note'))!)).toBe('Nicht vergessen');
    fireEvent.submit(view.getByRole('form', { name: 'Notiz' }));
    await waitFor(() => expect((view.getByLabelText('Text') as HTMLInputElement).value).toBe(''));
    expect(localStorage.getItem(key(accountId, 'note'))).toBeNull();
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('verhindert doppeltes Absenden und behält während des Speicherns neu eingegebenen Text', async () => {
    let finish!: () => void;
    const save = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const view = render(tree(id(), 'note', save));
    fireEvent.change(view.getByLabelText('Text'), { target: { value: 'Erste Notiz' } });
    act(() => { fireEvent.submit(view.getByRole('form')); fireEvent.submit(view.getByRole('form')); });
    expect(save).toHaveBeenCalledOnce();
    fireEvent.change(view.getByLabelText('Text'), { target: { value: 'Zweite Notiz' } });
    await act(async () => finish());
    expect((view.getByLabelText('Text') as HTMLInputElement).value).toBe('Zweite Notiz');
  });

  it('lässt verspätete Speicherung im alten Konto die Eingabe des neuen Kontos nicht löschen', async () => {
    const a = id(), b = id();
    let finish!: () => void;
    const save = () => new Promise<void>((resolve) => { finish = resolve; });
    const view = render(tree(a, 'note', save));
    fireEvent.change(view.getByLabelText('Text'), { target: { value: 'A' } });
    fireEvent.submit(view.getByRole('form'));
    view.rerender(tree(b, 'note'));
    fireEvent.change(view.getByLabelText('Text'), { target: { value: 'B' } });
    await act(async () => finish());
    expect((view.getByLabelText('Text') as HTMLInputElement).value).toBe('B');
    expect(localStorage.getItem(key(a, 'note'))).toBeNull();
    expect(JSON.parse(localStorage.getItem(key(b, 'note'))!)).toBe('B');
  });

  it('zeigt vollen Speicher, warnt vor Neuladen und kann nach Wiederherstellung erneut sichern', async () => {
    const accountId = id();
    const view = render(tree(accountId, 'note'));
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError'); });
    fireEvent.change(view.getByLabelText('Text'), { target: { value: 'Bleibt im Tab' } });
    expect((await view.findByRole('alert')).textContent).toContain('Behalte diesen Tab geöffnet');
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    write.mockRestore();
    fireEvent.click(view.getByRole('button', { name: 'Entwürfe erneut sichern' }));
    expect(JSON.parse(localStorage.getItem(key(accountId, 'note'))!)).toBe('Bleibt im Tab');
    expect(view.queryByRole('alert')).toBeNull();
  });

  it('meldet beschädigte Entwürfe statt sie beim Mount mit leerem Inhalt zu überschreiben', async () => {
    const accountId = id();
    localStorage.setItem(key(accountId, 'note'), '{broken');
    const view = render(tree(accountId, 'note'));
    await view.findByRole('alert');
    expect(localStorage.getItem(key(accountId, 'note'))).toBe('{broken');
    expect((view.getByLabelText('Text') as HTMLInputElement).value).toBe('');
    fireEvent.change(view.getByLabelText('Text'), { target: { value: 'Bewusst neu geschrieben' } });
    expect(view.queryByRole('alert')).toBeNull();
  });

  it('überschreibt einen neueren Entwurf aus einem anderen Tab erst nach ausdrücklicher Auswahl', async () => {
    const accountId = id(), storageKey = key(accountId, 'note');
    const view = render(tree(accountId, 'note'));
    fireEvent.change(view.getByLabelText('Text'), { target: { value: 'Fassung A' } });
    // Simulate another document writing after our last read. Even a delayed or
    // missing storage event must not permit the following edit to overwrite it.
    localStorage.setItem(storageKey, JSON.stringify('Fassung B'));
    fireEvent.change(view.getByLabelText('Text'), { target: { value: 'Fassung A, ergänzt' } });
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toBe('Fassung B');
    expect(JSON.parse(sessionStorage.getItem(`${storageKey}.tab`)!)).toBe('Fassung A, ergänzt');
    expect((await view.findByRole('alert')).textContent).toContain('in einem anderen Tab geändert');
    fireEvent.click(view.getByRole('button', { name: 'Fassung dieses Tabs behalten' }));
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toBe('Fassung A, ergänzt');
    expect(view.queryByRole('alert')).toBeNull();
  });

  it('erkennt externe Änderungen und erlaubt das bewusste Übernehmen ohne Kontovermischung', async () => {
    const accountId = id(), storageKey = key(accountId, 'note');
    const view = render(tree(accountId, 'note'));
    fireEvent.change(view.getByLabelText('Text'), { target: { value: 'Mein Text' } });
    act(() => {
      localStorage.setItem(storageKey, JSON.stringify('Anderer Tab'));
      window.dispatchEvent(new StorageEvent('storage', { key: storageKey, newValue: JSON.stringify('Anderer Tab') }));
    });
    expect((view.getByLabelText('Text') as HTMLInputElement).value).toBe('Mein Text');
    await view.findByRole('alert');
    fireEvent.click(view.getByRole('button', { name: 'Gespeicherte Fassung übernehmen' }));
    expect((view.getByLabelText('Text') as HTMLInputElement).value).toBe('Anderer Tab');
    expect(view.queryByRole('alert')).toBeNull();
  });

  it('stellt nach einem Refresh die eigene Tab-Fassung statt eines neueren fremden Entwurfs her', async () => {
    const accountId = id(), storageKey = key(accountId, 'note');
    localStorage.setItem(storageKey, JSON.stringify('Anderer Tab'));
    sessionStorage.setItem(`${storageKey}.tab`, JSON.stringify('Eigener Text vor dem Refresh'));
    const view = render(tree(accountId, 'note'));
    expect((view.getByLabelText('Text') as HTMLInputElement).value).toBe('Eigener Text vor dem Refresh');
    expect((await view.findByRole('alert')).textContent).toContain('in einem anderen Tab geändert');
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toBe('Anderer Tab');
  });

  it('bewahrt verfügbare und bereits eingegebene Texte, wenn ein Speicherzugriff blockiert wird', async () => {
    const accountId = id(), storageKey = key(accountId, 'note');
    localStorage.setItem(storageKey, JSON.stringify('Vorher gespeichert'));
    const getItem = Storage.prototype.getItem;
    const partial = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
      if (this === sessionStorage) throw new DOMException('Denied', 'SecurityError');
      return getItem.call(this, key);
    });
    const view = render(tree(accountId, 'note'));
    expect((view.getByLabelText('Text') as HTMLInputElement).value).toBe('Vorher gespeichert');
    await view.findByRole('alert');
    partial.mockRestore();
    fireEvent.click(view.getByRole('button', { name: 'Entwürfe erneut sichern' }));
    fireEvent.change(view.getByLabelText('Text'), { target: { value: 'Neue Eingabe' } });
    const blocked = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('Denied', 'SecurityError'); });
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: storageKey })));
    fireEvent.click(view.getByRole('button', { name: 'Entwürfe erneut sichern' }));
    expect((view.getByLabelText('Text') as HTMLInputElement).value).toBe('Neue Eingabe');
    blocked.mockRestore();
    fireEvent.click(view.getByRole('button', { name: 'Entwürfe erneut sichern' }));
    expect(view.queryByRole('alert')).toBeNull();
    expect((view.getByLabelText('Text') as HTMLInputElement).value).toBe('Neue Eingabe');
  });

  it('sichert den neueren Text im Arbeitsspeicher nach aufeinanderfolgenden Schreib- und Lesefehlern', async () => {
    const accountId = id(), storageKey = key(accountId, 'note');
    const view = render(tree(accountId, 'note'));
    fireEvent.change(view.getByLabelText('Text'), { target: { value: 'Ältere Fassung' } });
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError'); });
    fireEvent.change(view.getByLabelText('Text'), { target: { value: 'Neuere, noch ungesicherte Fassung' } });
    write.mockRestore();
    const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('Denied', 'SecurityError'); });
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: storageKey })));
    read.mockRestore();
    fireEvent.click(await view.findByRole('button', { name: 'Entwürfe erneut sichern' }));
    expect((view.getByLabelText('Text') as HTMLInputElement).value).toBe('Neuere, noch ungesicherte Fassung');
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toBe('Neuere, noch ungesicherte Fassung');
    expect(view.queryByRole('alert')).toBeNull();
  });
});
