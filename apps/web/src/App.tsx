import type { Locale } from '@wuerfelchronist/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, type User } from './lib/api';
import { AppContext, type Section } from './lib/app-context';
import { APP_NAME } from './marke';
import { flushAutosaves, restoreAutosaves, useDoc, useLive } from './lib/docs';
import type { Abenteuer } from '@wuerfelchronist/shared';
import { AbenteuerView, Uebersicht } from './views/Abenteuer';
import { BegegnungenView } from './views/Begegnungen';
import { SpieltischView } from './views/Spieltisch';
import { LogbuchView } from './views/Logbuch';
import { tr, type UiKey } from './lib/i18n';
import { activateAccountStore, rememberUser, rememberedUser, store } from './lib/store';
import { getRecordingState, stopRecording } from './lib/aufnahme';
import { LibraryUploadError, syncDocuments, syncLibrary } from './lib/sync';
import { clearActiveAppearance, useAppearance } from './lib/appearance';
import { historyIndex, initialRoute, OVERVIEW, parseRoute, recalledView, rememberView, routeForSection, routeHash, routeWithView, writeRoute, type AppRoute } from './lib/navigation';
import { WorkspaceShell } from './views/WorkspaceShell';
import { DraftStatus } from './views/DraftStatus';
import { LibraryView } from './views/Library';
import { LoginView } from './views/Login';
import { SettingsView } from './views/Settings';
import { HeroesView } from './views/Heroes';
import { WuerfelKameraView } from './views/WuerfelKamera';
import { getKameraSnapshot, initialisiereKamera, kameraKontext, stopKamera } from './lib/wuerfel/laufzeit';
import { useAktiveSitzung } from './lib/kampf';
import { clearLocalLogout, localLogout, settleLogout, signOut, type LocalLogout } from './lib/session';
import { SpeicherStatus } from './views/SpeicherStatus';


function readLocale(): Locale {
  try { return localStorage.getItem('wuerfelchronist.locale') === 'en' ? 'en' : 'de'; } catch { return 'de'; }
}

export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [logoutState, setLogoutState] = useState(() => { try { return localLogout(); } catch { return null; } });
  const locale = readLocale();
  const login = useCallback(async (next: User, explicit = false) => {
    stopKamera();
    await stopRecording();
    const accountStore = await activateAccountStore(next.id);
    await restoreAutosaves(accountStore);
    if (!explicit && localLogout()) { setUser(null); return; }
    await rememberUser(JSON.stringify(next));
    if (explicit) { clearLocalLogout(); setLogoutState(null); }
    else if (localLogout()) { setUser(null); return; }
    setError('');
    setUser(next);
  }, []);
  useEffect(() => {
    let active = true;
    const load = async () => {
      if (localLogout()) {
        setUser(null);
        const state = await settleLogout();
        if (active) setLogoutState(state);
        return;
      }
      let next: User | null = null;
      try { next = (await api<{ user: User }>('/api/auth/me')).user; }
      catch (e) {
        if (!(e instanceof ApiError)) {
          const cached = await rememberedUser();
          try { next = cached ? JSON.parse(cached) as User : null; } catch { next = null; }
        }
      }
      if (!active) return;
      if (localLogout()) { setLogoutState(localLogout()); setUser(null); return; }
      if (next) await login(next);
      else setUser(null);
    };
    void load().catch(() => setError(locale === 'de' ? 'Der lokale Speicher konnte nicht geöffnet werden.' : 'The local store could not be opened.'));
    return () => { active = false; };
  }, [login, locale]);
  useEffect(() => {
    const retry = () => { if (localLogout()?.pending) void settleLogout().then(setLogoutState).catch(() => undefined); };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, []);
  if (error) return <div className="center error" role="alert">{error}</div>;
  if (user === undefined) return <div className="center muted">…</div>;
  if (user === null) return <>
    {logoutState?.pending && <p className="warn" role="status">{locale === 'de'
      ? 'Auf diesem Gerät abgemeldet. Die Abmeldung beim Server steht noch aus und wird beim nächsten Verbindungsversuch wiederholt.'
      : 'Signed out on this device. Server sign-out is pending and will be retried on the next connection attempt.'}</p>}
    {logoutState?.accountChanged && <p className="warn" role="status">{locale === 'de'
      ? 'In einem anderen Tab wurde das Konto gewechselt. Melde dich ausdrücklich mit dem gewünschten Konto an.'
      : 'The account changed in another tab. Sign in explicitly with the account you want to use.'}</p>}
    <LoginView locale={locale} onLogin={(next) => {
      void login(next, true).catch(() => setError(locale === 'de' ? 'Der lokale Speicher konnte nicht geöffnet werden.' : 'The local store could not be opened.'));
    }} />
  </>;
  // Remount every live query and editor when the account changes.
  return <AccountApp key={user.id} user={user} onLogout={(state) => { setLogoutState(state); setUser(null); }} />;
}

function AccountApp({ user, onLogout }: { user: User; onLogout(state: LocalLogout): void }) {
  const [accountStore] = useState(() => store);
  const [locale, setLocaleState] = useState<Locale>(() => {
    try { return localStorage.getItem('wuerfelchronist.locale') === 'en' ? 'en' : 'de'; }
    catch { return user.locale; }
  });
  const [route, setRoute] = useState(() => initialRoute(user.id));
  const routeRef = useRef(route);
  const committedHash = useRef(location.hash);
  const observedHash = useRef(location.hash);
  const committedIndex = useRef(historyIndex());
  const rollback = useRef<{ index: number; hash: string } | null>(null);
  const transition = useRef(0);
  const alive = useRef(true);
  const [navigationPending, setNavigationPending] = useState(false);
  const navigating = useRef(false);
  const [online, setOnline] = useState(navigator.onLine);
  const pending = useLive(() => accountStore.pendingCount(), [accountStore.name], 0);
  const [syncError, setSyncError] = useState('');
  const [initialSync, setInitialSync] = useState(navigator.onLine ? 'loading' : 'ready');
  const [syncActive, setSyncActive] = useState(navigator.onLine);
  const syncing = useRef<Promise<void> | null>(null);
  const [logoutError, setLogoutError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const logoutRunning = useRef(false);
  const [cameraError, setCameraError] = useState(false);
  const [wechselError, setWechselError] = useState(false);
  const [viewStorageError, setViewStorageError] = useState(false);
  const geladen = useDoc<Abenteuer>(route.abenteuerId);
  const abenteuer = geladen?.doc.type === 'abenteuer' && (geladen.data.system === 'dsa5' || geladen.data.system === 'dnd2024') ? geladen : null;
  const system = abenteuer?.data.system ?? null;
  const appearance = useAppearance(user.id, route.abenteuerId && route.section !== 'uebersicht' && route.section !== 'einstellungen'
    ? (geladen === undefined || (!abenteuer && initialSync === 'loading') ? undefined : abenteuer?.data.themeOverride ?? null)
    : null);
  const sitzung = useAktiveSitzung(abenteuer?.id ?? null);
  const heldenIds = useLive(async () => system ? (await accountStore.docs.where('type').equals('held').toArray()).filter((d) => !d.deleted && d.system === system).map((d) => d.id) : [], [accountStore.name, system], [] as string[]);
  const kameraRef = useRef({ sitzungId: null as string | null, heldenIds: [] as string[], abenteuerId: undefined as string | undefined });
  kameraRef.current = { sitzungId: sitzung?.id ?? null, heldenIds, abenteuerId: abenteuer?.id };

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; transition.current++; };
  }, []);
  useEffect(() => {
    let active = true;
    void initialisiereKamera(accountStore)
      .then(() => { if (active) kameraKontext(kameraRef.current.sitzungId, kameraRef.current.heldenIds, kameraRef.current.abenteuerId); })
      .catch(() => { if (active) setCameraError(true); });
    return () => { active = false; stopKamera(); };
  }, [accountStore]);
  useEffect(() => { kameraKontext(sitzung?.id ?? null, heldenIds, abenteuer?.id); }, [sitzung?.id, heldenIds, abenteuer?.id]);
  useEffect(() => {
    document.documentElement.lang = locale;
    const title = tr(locale, `nav.${route.section}` as UiKey);
    document.title = `${title}${abenteuer ? ` · ${abenteuer.data.name}` : ''} — ${APP_NAME[locale]}`;
  }, [locale, route.section, abenteuer?.data.name]);

  const runSync = useCallback(async () => {
    if (!navigator.onLine || accountStore.syncSignal.aborted) return;
    if (syncing.current) return syncing.current;
    setSyncActive(true);
    const work = (async () => {
      try {
        await syncDocuments(accountStore);
        if (alive.current) setInitialSync('ready');
        await syncLibrary(accountStore);
        if (alive.current && !accountStore.syncSignal.aborted) setSyncError('');
      } catch (error) {
        if (alive.current && !accountStore.syncSignal.aborted) {
          setInitialSync('error');
          setSyncError(error instanceof LibraryUploadError
            ? (locale === 'de' ? 'Diese Bibliothekseinträge bleiben lokal und brauchen eine Korrektur: ' : 'These library entries are kept locally and need correction: ')
              + error.failures.map((entry) => `${entry.name} (HTTP ${entry.status})`).join(', ')
            : locale === 'de' ? 'Abgleich nicht möglich. Lokale Änderungen bleiben auf diesem Gerät und werden erneut gesendet, sobald der Server erreichbar und die Anmeldung gültig ist.' : 'Sync unavailable. Local changes stay on this device and will be retried when the server is reachable and the session is valid.');
        }
      }
    })();
    syncing.current = work;
    try { await work; } finally {
      syncing.current = null;
      if (alive.current) setSyncActive(false);
    }
  }, [accountStore, locale]);

  useEffect(() => {
    if (pending === 0 || !online) return;
    const timer = setTimeout(() => void runSync(), 3000);
    return () => clearTimeout(timer);
  }, [pending, online, runSync]);
  useEffect(() => {
    const on = () => { setOnline(true); void runSync(); };
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, [runSync]);
  useEffect(() => {
    void runSync();
    const timer = setInterval(() => void runSync(), 60_000);
    return () => clearInterval(timer);
  }, [runSync]);

  // All navigation, including browser history, goes through the same save/context guard.
  const navigate = async (next: AppRoute, mode: 'push' | 'replace' | 'history' = 'push', requestedHash = routeHash(next)) => {
    if (logoutRunning.current || accountStore.syncSignal.aborted) {
      if (mode === 'history') writeRoute(routeRef.current, user.id, true, committedHash.current);
      return;
    }
    if (mode === 'push' && !next.invalid && !routeRef.current.invalid && requestedHash === committedHash.current) return;
    const ticket = ++transition.current;
    const targetIndex = historyIndex();
    const current = () => alive.current && ticket === transition.current && !accountStore.syncSignal.aborted;
    navigating.current = true;
    setNavigationPending(true);
    setWechselError(false);
    const restore = () => {
      if (mode === 'history' && current()) {
        if (targetIndex !== null && committedIndex.current !== null && targetIndex !== committedIndex.current) {
          rollback.current = { index: committedIndex.current, hash: committedHash.current };
          history.go(committedIndex.current - targetIndex);
        } else {
          writeRoute(routeRef.current, user.id, true, committedHash.current);
          observedHash.current = committedHash.current;
        }
      }
    };
    try {
      await flushAutosaves(accountStore);
      if (!current()) return;
      if (next.abenteuerId !== routeRef.current.abenteuerId) {
        if (getRecordingState().status !== 'idle' || getKameraSnapshot().wuerfe.length) {
          const question = locale === 'de'
            ? 'Abenteuer wechseln oder schließen? Die laufende Aufnahme wird gespeichert und gestoppt. Unbestätigte Kamerawürfe werden verworfen. Der Spielabend bleibt erhalten.'
            : 'Switch or close adventure? The current recording is saved and stopped. Unconfirmed camera rolls are discarded. The game session is retained.';
          if (!window.confirm(question)) { restore(); return; }
        }
        await stopRecording();
        if (!current()) return;
        stopKamera();
        kameraKontext(null, []);
      }
      if (mode !== 'history') writeRoute(next, user.id, mode === 'replace', requestedHash);
      else writeRoute(next, user.id, true, requestedHash);
      routeRef.current = next;
      committedHash.current = requestedHash;
      committedIndex.current = historyIndex();
      observedHash.current = requestedHash;
      setViewStorageError(!rememberView(user.id, next));
      setRoute(next);
    } catch {
      if (current()) { restore(); setWechselError(true); }
    } finally {
      if (current() && !rollback.current) { navigating.current = false; setNavigationPending(false); }
    }
  };
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  useEffect(() => {
    const followHistory = () => {
      if (rollback.current?.hash === location.hash && rollback.current.index === historyIndex()) {
        rollback.current = null;
        observedHash.current = location.hash;
        navigating.current = false;
        setNavigationPending(false);
        return;
      }
      if (location.hash === observedHash.current) return;
      observedHash.current = location.hash;
      const owner = (history.state as { wuerfelchronistAccount?: string } | null)?.wuerfelchronistAccount;
      const next = owner && owner !== user.id ? { ...OVERVIEW } : parseRoute(location.hash);
      void navigateRef.current(next, 'history', owner && owner !== user.id ? routeHash(next) : location.hash || routeHash(next));
    };
    window.addEventListener('popstate', followHistory);
    window.addEventListener('hashchange', followHistory);
    return () => { window.removeEventListener('popstate', followHistory); window.removeEventListener('hashchange', followHistory); };
  }, [user.id]);

  const destination = (section: Section) => section === routeRef.current.section && !routeRef.current.invalid ? routeRef.current : recalledView(user.id, routeForSection(routeRef.current, section));
  const go = (section: Section) => { void navigate(destination(section)); };
  const ctx = {
    user, locale,
    setLocale: (value: Locale) => {
      try { localStorage.setItem('wuerfelchronist.locale', value); } catch { /* The open app still changes language. */ }
      setLocaleState(value);
    },
    ...appearance,
    online, pending, loggingOut, navigationPending,
    abenteuerId: abenteuer?.id ?? null,
    abenteuerSystem: system,
    setAbenteuerId: (id: string | null) => { void navigate(id ? recalledView(user.id, { section: 'abenteuer', abenteuerId: id }) : { ...OVERVIEW }); },
    section: route.section,
    go,
    href: (section: Section) => routeHash(destination(section)),
    view: { tab: route.tab, item: route.item },
    setView: (patch: { tab?: string | null; item?: string | null }, options?: { replace?: boolean }) => {
      // A late list response must never select an item in a different page or tab.
      if (routeRef.current !== route || (navigating.current && options?.replace)) return;
      const next = routeWithView(route, patch);
      const hash = routeHash(next);
      if (parseRoute(hash).invalid || hash === committedHash.current) return;
      void navigate(next, options?.replace ? 'replace' : 'push');
    },
    logout: () => {
      if (logoutRunning.current || navigating.current) return;
      logoutRunning.current = true;
      setLoggingOut(true);
      setLogoutError('');
      void (async () => {
        await flushAutosaves(accountStore);
        await stopRecording();
        stopKamera();
        accountStore.pauseSync();
        const result = await signOut(user.id);
        clearActiveAppearance();
        writeRoute(OVERVIEW, user.id, true);
        onLogout(result);
      })().catch((error: unknown) => {
        accountStore.resumeSync();
        const messages = locale === 'de' ? {
          changed: 'Die Anmeldung wurde in einem anderen Tab geändert. Lade die Seite neu, um das aktuelle Konto zu sehen.',
          server: 'Die Abmeldung beim Server ist fehlgeschlagen. Du bist weiterhin angemeldet; bitte erneut versuchen.',
          local: 'Abmelden fehlgeschlagen: Lokale Änderungen oder die Aufnahme konnten nicht vollständig gespeichert werden. Bitte erneut versuchen.',
        } : {
          changed: 'The account changed in another tab. Reload the page to see the current account.',
          server: 'Server sign-out failed. You are still signed in; please try again.',
          local: 'Sign-out failed: local changes or the recording could not be fully saved. Please try again.',
        };
        setLogoutError(error instanceof ApiError ? error.status === 409 ? messages.changed : messages.server : messages.local);
      }).finally(() => { logoutRunning.current = false; setLoggingOut(false); });
    },
  };
  const waitingForAdventure = route.abenteuerId && (geladen === undefined || (!abenteuer && initialSync === 'loading' && online));
  return (
    <AppContext.Provider value={ctx}>
      {syncError && <p className="warn" role="status">{syncError}</p>}
      {logoutError && <p className="error" role="alert">{logoutError}</p>}
      <SpeicherStatus db={accountStore} />
      <DraftStatus />
      {viewStorageError && <p className="warn" role="status">{locale === 'de' ? 'Die aktuelle Ansicht bleibt über ihre Adresse erreichbar. Der Browser konnte sie nicht zusätzlich für spätere Bereichswechsel merken.' : 'The current view remains available at its URL. The browser could not also remember it for later section changes.'}</p>}
      {cameraError && <p className="error" role="alert">{locale === 'de' ? 'Die lokalen Einstellungen der Würfelkamera konnten nicht geladen werden. Bitte die Seite neu laden.' : 'Local dice-camera settings could not be loaded. Please reload the page.'}</p>}
      {wechselError && <p className="error" role="alert">{locale === 'de' ? 'Die Ansicht konnte nicht gewechselt werden. Prüfe, ob lokale Änderungen und die Aufnahme vollständig gespeichert wurden.' : 'The view could not be changed. Check whether local changes and the recording were fully saved.'}</p>}
      <WorkspaceShell abenteuer={abenteuer} syncStatus={syncActive ? 'running' : syncError ? 'error' : 'idle'}>
        {route.invalid ? <RouteUnavailable locale={locale} invalid onOverview={() => void navigate({ ...OVERVIEW })} />
          : route.section === 'uebersicht' ? <Uebersicht />
          : route.section === 'einstellungen' ? <SettingsView />
          : waitingForAdventure ? <section className="workspace-empty" role="status"><h1>{locale === 'de' ? 'Abenteuer wird geladen' : 'Loading adventure'}</h1><p>{locale === 'de' ? 'Deine gewählte Ansicht bleibt erhalten.' : 'Your selected view is retained.'}</p></section>
          : abenteuer && system ? <AbenteuerBereich key={`${abenteuer.id}:${system}`} section={route.section} system={system} />
          : <RouteUnavailable locale={locale} offline={!online} onOverview={() => void navigate({ ...OVERVIEW })} onRetry={() => { setInitialSync('loading'); void runSync(); }} />}
      </WorkspaceShell>
    </AppContext.Provider>
  );
}

function RouteUnavailable({ locale, invalid, offline, onOverview, onRetry }: { locale: Locale; invalid?: boolean; offline?: boolean; onOverview(): void; onRetry?(): void }) {
  return <section className="workspace-empty" role="status">
    <p className="eyebrow">{locale === 'de' ? 'Ansicht nicht verfügbar' : 'View unavailable'}</p>
    <h1>{locale === 'de' ? invalid ? 'Diese Adresse ist ungültig' : 'Abenteuer nicht verfügbar' : invalid ? 'This address is invalid' : 'Adventure unavailable'}</h1>
    <p>{locale === 'de'
      ? invalid ? 'Öffne einen Bereich über die Navigation oder kehre zur Übersicht zurück.' : offline ? 'Dieses Abenteuer ist auf dem Gerät noch nicht verfügbar. Verbinde dich mit dem Server und versuche es erneut.' : 'Das Abenteuer wurde noch nicht geladen, wurde gelöscht oder gehört nicht zu diesem Konto.'
      : invalid ? 'Open a section from the navigation or return to the overview.' : offline ? 'This adventure is not available on this device yet. Connect to the server and try again.' : 'The adventure has not loaded, was deleted or does not belong to this account.'}</p>
    <div className="row"><button type="button" className="primary" onClick={onOverview}>{locale === 'de' ? 'Zur Abenteuerübersicht' : 'Adventure overview'}</button>{onRetry && <button type="button" onClick={onRetry} disabled={offline}>{locale === 'de' ? 'Erneut laden' : 'Try again'}</button>}</div>
  </section>;
}

function AbenteuerBereich({ section, system }: { section: Section; system: Abenteuer['system'] }) {
  switch (section) {
    case 'bibliothek': return <LibraryView system={system} />;
    case 'helden': return <HeroesView system={system} />;
    case 'wuerfelkamera': return <WuerfelKameraView />;
    case 'abenteuer': return <AbenteuerView />;
    case 'begegnungen': return <BegegnungenView />;
    case 'spieltisch': return <SpieltischView />;
    case 'logbuch': return <LogbuchView />;
    default: return <Uebersicht />;
  }
}
