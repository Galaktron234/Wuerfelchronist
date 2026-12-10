import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { activateAccountStore, rememberedUser, rememberUser, store, type LocalStore } from '../src/lib/store';
import { localLogout, signOut } from '../src/lib/session';
import * as recording from '../src/lib/aufnahme';

vi.mock('../src/lib/sync', async (importOriginal) => ({ ...await importOriginal<typeof import('../src/lib/sync')>(), syncDocuments: vi.fn(async () => undefined), syncLibrary: vi.fn(async () => undefined) }));

let db: LocalStore;
beforeEach(() => {
  localStorage.clear();
  history.replaceState(null, '', '/');
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
});
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await rememberUser('');
  if (db) await db.delete();
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const user = () => ({ id: crypto.randomUUID(), username: 'testuser', displayName: 'Testperson', isAdmin: false, locale: 'de' as const });

describe('Abmelden in der Oberfläche', () => {
  it('zeigt den Knopf direkt in der Navigation und bleibt bei Serverfehlern mit aktivem Sync angemeldet', async () => {
    const account = user();
    let logoutStatus = 500;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/api/auth/me') return json({ user: account });
      if (url === '/api/auth/logout') return json(logoutStatus === 200 ? { ok: true } : { error: 'serverfehler' }, logoutStatus);
      if (url === '/api/setup') return json({ needsSetup: false });
      throw new Error(`Unexpected request: ${url}`);
    }));
    const view = render(<App />);
    const logout = await view.findByRole('button', { name: 'Abmelden' });
    db = store;
    fireEvent.click(logout);
    await view.findByText(/Die Abmeldung beim Server ist fehlgeschlagen/);
    expect(store.syncSignal.aborted).toBe(false);
    expect(localLogout()).toBeNull();
    expect(JSON.parse(await rememberedUser()).id).toBe(account.id);
    expect(view.queryByRole('heading', { name: 'Anmelden' })).toBeNull();
    logoutStatus = 200;
    await waitFor(() => expect((logout as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(logout);
    await view.findByRole('button', { name: 'Anmelden' });
    expect(localLogout()).toMatchObject({ accountId: account.id, pending: false });
    expect(await rememberedUser()).toBe('');
  });

  it('öffnet nach Offline-Abmelden beim Neustart weder den alten Cookie noch den gecachten Benutzer', async () => {
    const account = user();
    db = await activateAccountStore(account.id);
    await rememberUser(JSON.stringify(account));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await signOut(account.id);
    const fetcher = vi.fn(async (url: string) => {
      if (url === '/api/auth/me') return json({ user: account });
      if (url === '/api/setup') return json({ needsSetup: false });
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal('fetch', fetcher);
    const view = render(<App />);
    await view.findByRole('button', { name: 'Anmelden' });
    expect(view.getByText(/Auf diesem Gerät abgemeldet/)).toBeDefined();
    expect(fetcher.mock.calls.map(([url]) => url)).not.toContain('/api/auth/me');
    expect(localLogout()?.pending).toBe(true);
  });

  it('sperrt neue Eingaben während Audioabschluss und Serverrequest und gibt sie bei Fehlschlag wieder frei', async () => {
    const account = user();
    let finishRequest!: (response: Response) => void;
    const fetcher = vi.fn(async (url: string) => {
      if (url === '/api/auth/me') return json({ user: account });
      if (url === '/api/auth/logout') return new Promise<Response>((resolve) => { finishRequest = resolve; });
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal('fetch', fetcher);
    const view = render(<App />);
    const logout = await view.findByRole('button', { name: 'Abmelden' });
    db = store;
    let finishRecording!: () => void;
    vi.spyOn(recording, 'stopRecording').mockReturnValueOnce(new Promise<void>((resolve) => { finishRecording = resolve; }));
    fireEvent.click(logout);
    await waitFor(() => expect(view.container.querySelector('main')?.hasAttribute('inert')).toBe(true));
    expect(!!view.container.querySelector('nav')?.closest('[inert]')).toBe(true);
    expect(fetcher.mock.calls.map(([url]) => url)).not.toContain('/api/auth/logout');
    finishRecording();
    await waitFor(() => expect(finishRequest).toBeDefined());
    expect(view.container.querySelector('main')?.hasAttribute('inert')).toBe(true);
    finishRequest(json({ error: 'serverfehler' }, 500));
    await view.findByText(/Die Abmeldung beim Server ist fehlgeschlagen/);
    expect(view.container.querySelector('main')?.hasAttribute('inert')).toBe(false);
    expect(!!view.container.querySelector('nav')?.closest('[inert]')).toBe(false);
    expect(store.syncSignal.aborted).toBe(false);
  });
  it('zeigt bei gesperrtem Browserspeicher einen verständlichen Fehler statt beim Rendern abzustürzen', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('blocked', 'SecurityError'); });
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const view = render(<App />);
    expect((await view.findByRole('alert')).textContent).toContain('lokale Speicher');
    expect(fetcher).not.toHaveBeenCalled();
  });

});
