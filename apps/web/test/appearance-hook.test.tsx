import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppearanceState } from '@wuerfelchronist/shared';
import { clearActiveAppearance, useAppearance } from '../src/lib/appearance';
import { ACTIVE_APPEARANCE, AppearanceController, appearanceKey } from '../src/lib/appearance-state';

const light: AppearanceState = { themeId: 'aventurien', allowAdventureTheme: false, revision: 0 };
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, '', '/#/abenteuer/a/logbuch');
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function prepare(accountId: string, value: Partial<AppearanceState>) {
  const controller = new AppearanceController(accountId, { online: () => false });
  controller.set(value);
}

describe('Darstellung beim Navigieren und Neuladen', () => {
  it.each(['Hintergrundtab', 'ohne Online-Ereignis'])('sendet die Offline-Auswahl nach dem Neuladen genau einmal (%s)', async (scenario) => {
    vi.useFakeTimers();
    const connection = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(scenario === 'Hintergrundtab' ? 'hidden' : 'visible');
    let server = { ...light, themeId: 'duester' } as AppearanceState;
    const request = vi.fn(async (_url: string, init: RequestInit) => {
      if (init.method === 'PUT') server = { ...JSON.parse(String(init.body)), revision: server.revision + 1 };
      return Response.json(server);
    });
    vi.stubGlobal('fetch', request);
    prepare('one', { themeId: 'aventurien' });
    const hook = renderHook(() => useAppearance('one', null));
    expect(hook.result.current.appearanceStatus).toBe('pending');
    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(request).not.toHaveBeenCalled();
    connection.mockReturnValue(true);
    await act(async () => {
      if (scenario === 'Hintergrundtab') window.dispatchEvent(new Event('online'));
      else await vi.advanceTimersByTimeAsync(6000);
    });
    expect(hook.result.current.appearanceStatus).toBe('synced');
    expect(server).toEqual({ ...light, revision: 1 });
    await act(() => vi.advanceTimersByTimeAsync(10000));
    expect(request.mock.calls.map(([, init]) => init.method)).toEqual(['GET', 'PUT']);
  });

  it('wendet Abenteuerfarben ausschließlich nach bewusstem Einschalten an', async () => {
    let server = { ...light, themeId: 'duester' as const, revision: 3 } as AppearanceState;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      if (init.method === 'PUT') server = { ...JSON.parse(String(init.body)), revision: server.revision + 1 };
      return new Response(JSON.stringify(server), { headers: { 'content-type': 'application/json' } });
    }));
    const hook = renderHook(({ adventure }: { adventure: string }) => useAppearance('one', adventure), { initialProps: { adventure: 'aventurien' } });
    await waitFor(() => expect(hook.result.current.appearanceStatus).toBe('synced'));
    expect(hook.result.current.effectiveThemeId).toBe('duester');
    expect(document.documentElement.dataset.theme).toBe('duester');
    act(() => hook.result.current.setAllowAdventureTheme(true));
    expect(hook.result.current.effectiveThemeId).toBe('aventurien');
    await waitFor(() => expect(hook.result.current.appearanceStatus).toBe('synced'));
    hook.rerender({ adventure: 'finsterwald' });
    expect(document.documentElement.dataset.theme).toBe('duester');
    act(() => hook.result.current.setThemeId('aventurien'));
    expect(hook.result.current.themeId).toBe('aventurien');
    expect(hook.result.current.effectiveThemeId).toBe('duester');
    act(() => hook.result.current.setAllowAdventureTheme(false));
    expect(document.documentElement.dataset.theme).toBe('aventurien');
    await waitFor(() => expect(hook.result.current.appearanceStatus).toBe('synced'));
  });

  it('behält beim langsamen Laden genau dieser Route das ausdrücklich gewählte Abenteuer-Theme', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    prepare('one', { themeId: 'aventurien', allowAdventureTheme: true });
    localStorage.setItem(ACTIVE_APPEARANCE, JSON.stringify({ accountId: 'one', themeId: 'duester', route: location.href, source: 'adventure' }));
    const hook = renderHook(({ adventure }: { adventure: string | undefined }) => useAppearance('one', adventure), { initialProps: { adventure: undefined as string | undefined } });
    expect(hook.result.current.effectiveThemeId).toBe('duester');
    hook.rerender({ adventure: 'finsterwald' });
    act(() => { history.replaceState(null, '', '/#/abenteuer/a/bibliothek'); });
    hook.rerender({ adventure: 'finsterwald' });
    expect(JSON.parse(localStorage.getItem(ACTIVE_APPEARANCE)!).route).toBe(location.href);
    hook.unmount();
    const reloaded = renderHook(() => useAppearance('one', undefined));
    expect(reloaded.result.current.effectiveThemeId).toBe('duester');
    expect(document.documentElement.dataset.theme).toBe('duester');
  });

  it('übernimmt beim Kontowechsel keine aktive Darstellung aus einem fremden Konto', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    prepare('one', { themeId: 'duester', allowAdventureTheme: true });
    const hook = renderHook(({ accountId }: { accountId: string }) => useAppearance(accountId, undefined), { initialProps: { accountId: 'one' } });
    expect(hook.result.current.effectiveThemeId).toBe('duester');
    hook.rerender({ accountId: 'two' });
    expect(hook.result.current).toMatchObject({ themeId: 'aventurien', allowAdventureTheme: false, effectiveThemeId: 'aventurien' });
    expect(document.documentElement.dataset.theme).toBe('aventurien');
  });

  it('übernimmt Änderungen eines zweiten Tabs für dasselbe Konto sofort', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const hook = renderHook(() => useAppearance('one', null));
    act(() => {
      prepare('one', { themeId: 'duester' });
      window.dispatchEvent(new StorageEvent('storage', { key: appearanceKey('one') }));
    });
    expect(hook.result.current.themeId).toBe('duester');
    expect(document.documentElement.dataset.theme).toBe('duester');
  });

  it('verwendet nach dem Abmelden das persönliche Theme ohne Abenteuerbindung', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    prepare('one', { themeId: 'aventurien', allowAdventureTheme: true });
    const hook = renderHook(() => useAppearance('one', 'duester'));
    expect(document.documentElement.dataset.theme).toBe('duester');
    hook.unmount();
    clearActiveAppearance();
    expect(document.documentElement.dataset.theme).toBe('aventurien');
    expect(JSON.parse(localStorage.getItem(ACTIVE_APPEARANCE)!)).not.toHaveProperty('accountId');
  });
});
