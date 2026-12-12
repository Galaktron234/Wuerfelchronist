import { useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from 'react';
import { ACTIVE_APPEARANCE, AppearanceController, appearanceKey, appearanceStorage } from './appearance-state';
import { applyTheme, knownThemeId, normaliseThemeId, themeFor } from './themes';

type ActiveAppearance = { accountId?: string; themeId: string; route: string; source: 'account' | 'adventure' };

function activeAppearance(): ActiveAppearance | null {
  let raw: string | null = null;
  try { raw = sessionStorage.getItem(ACTIVE_APPEARANCE); } catch { /* use the browser fallback */ }
  try {
    const value = JSON.parse(raw ?? appearanceStorage()?.getItem(ACTIVE_APPEARANCE) ?? 'null') as Record<string, unknown> | null;
    return value && (value.accountId === undefined || typeof value.accountId === 'string') && knownThemeId(value.themeId) && typeof value.route === 'string'
      ? { accountId: value.accountId, themeId: normaliseThemeId(value.themeId), route: value.route, source: value.source === 'adventure' ? 'adventure' : 'account' } : null;
  } catch { return null; }
}

function rememberActive(value: ActiveAppearance): void {
  const json = JSON.stringify(value);
  // Effective adventure colors belong to this tab, not another tab's current route.
  try { sessionStorage.setItem(ACTIVE_APPEARANCE, json); } catch { /* cosmetic cache only */ }
  try { appearanceStorage()?.setItem(ACTIVE_APPEARANCE, json); } catch { /* account cache reports persistence errors */ }
}

/** Also used when rendering App directly in tests, outside the entry-point bootstrap. */
export function initializeAppearance(): void {
  applyTheme(themeFor(document.documentElement.dataset.theme ?? activeAppearance()?.themeId));
}

export function clearActiveAppearance(): void {
  const active = activeAppearance();
  let personal: unknown;
  try { personal = JSON.parse(appearanceStorage()?.getItem(appearanceKey(active?.accountId ?? '')) ?? 'null')?.themeId; } catch { /* use the default */ }
  const themeId = normaliseThemeId(personal);
  rememberActive({ themeId, route: location.href, source: 'account' });
  applyTheme(themeFor(themeId));
}

export function useAppearance(accountId: string, adventureThemeId: string | null | undefined) {
  const controller = useMemo(() => new AppearanceController(accountId), [accountId]);
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const active = activeAppearance();
  const route = location.href;
  const heldAdventure = snapshot.allowAdventureTheme && adventureThemeId === undefined && active?.accountId === accountId && active.route === route && active.source === 'adventure';
  const usesAdventure = snapshot.allowAdventureTheme && knownThemeId(adventureThemeId) || heldAdventure;
  const effectiveThemeId = heldAdventure ? normaliseThemeId(active!.themeId) : usesAdventure ? normaliseThemeId(adventureThemeId) : snapshot.themeId;

  useLayoutEffect(() => {
    applyTheme(themeFor(effectiveThemeId));
    rememberActive({ accountId, themeId: effectiveThemeId, route, source: usesAdventure ? 'adventure' : 'account' });
  }, [accountId, effectiveThemeId, adventureThemeId, route, usesAdventure]);

  useEffect(() => {
    controller.start();
    const storage = (event: StorageEvent) => { if (event.key === appearanceKey(accountId) || event.key === null) controller.receiveStorage(); };
    const refresh = () => { if (document.visibilityState !== 'hidden') void controller.sync(); };
    window.addEventListener('storage', storage);
    window.addEventListener('online', controller.sync);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      controller.stop();
      window.removeEventListener('storage', storage);
      window.removeEventListener('online', controller.sync);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.clearInterval(timer);
    };
  }, [accountId, controller]);

  // An offline reload can miss the online event. Check connectivity locally until
  // the first reconnect, then leave further retries to the regular refresh.
  useEffect(() => {
    if (snapshot.appearanceStatus !== 'pending' || navigator.onLine) return;
    const timer = window.setInterval(() => {
      if (!navigator.onLine) return;
      window.clearInterval(timer);
      void controller.sync();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [controller, snapshot.appearanceStatus]);

  return { ...snapshot, effectiveThemeId,
    setThemeId: (id: string) => controller.set({ themeId: normaliseThemeId(id) }),
    setAllowAdventureTheme: (allowAdventureTheme: boolean) => controller.set({ allowAdventureTheme }),
  };
}
