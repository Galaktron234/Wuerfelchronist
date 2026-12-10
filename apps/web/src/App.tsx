import type { Locale } from '@wuerfelchronist/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, type User } from './lib/api';
import { AppContext, erlaubterBereich, useApp, type Section } from './lib/app-context';
import { APP_NAME, ZeichenKlein } from './marke';
import { flushAutosaves, useDoc, useLive, type Doc } from './lib/docs';
import type { Abenteuer, Kampagne } from '@wuerfelchronist/shared';
import { AbenteuerView, Uebersicht } from './views/Abenteuer';
import { KonflikteKnopf } from './views/Konflikte';
import { BegegnungenView } from './views/Begegnungen';
import { SpieltischView } from './views/Spieltisch';
import { LogbuchView } from './views/Logbuch';
import { type UiKey } from './lib/i18n';
import { activateAccountStore, rememberUser, rememberedUser, store } from './lib/store';
import { getRecordingState, stopRecording } from './lib/aufnahme';
import { LibraryUploadError, syncDocuments, syncLibrary } from './lib/sync';
import { applyTheme, THEMES } from './lib/themes';
import { LibraryView } from './views/Library';
import { LoginView } from './views/Login';
import { SettingsView } from './views/Settings';
import { HeroesView } from './views/Heroes';
import { AufnahmeStatus } from './views/Aufnahme';
import { KameraStatus, WuerfelKameraView } from './views/WuerfelKamera';
import { getKameraSnapshot, initialisiereKamera, kameraKontext, stopKamera } from './lib/wuerfel/laufzeit';
import { useAktiveSitzung } from './lib/kampf';
import { clearLocalLogout, localLogout, settleLogout, signOut, type LocalLogout } from './lib/session';
import { SpeicherStatus } from './views/SpeicherStatus';


export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [logoutState, setLogoutState] = useState(localLogout);
  const locale: Locale = localStorage.getItem('wuerfelchronist.locale') === 'en' ? 'en' : 'de';
  const login = useCallback(async (next: User, explicit = false) => {
    stopKamera();
    await stopRecording();
    await activateAccountStore(next.id);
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
  const selectionKey = `wuerfelchronist.${user.id}.abenteuer`;
  const [locale, setLocaleState] = useState<Locale>(() => (localStorage.getItem('wuerfelchronist.locale') === 'en' ? 'en' : 'de'));
  const [themeId, setThemeIdState] = useState(() => localStorage.getItem('wuerfelchronist.theme') ?? 'aventurien');
  const [online, setOnline] = useState(navigator.onLine);
  const pending = useLive(() => accountStore.pendingCount(), [accountStore.name], 0);
  const [abenteuerId, setAbenteuerIdState] = useState<string | null>(() => localStorage.getItem(selectionKey));
  const [section, setSection] = useState<Section>(() => (localStorage.getItem(selectionKey) ? 'spieltisch' : 'uebersicht'));
  const [syncError, setSyncError] = useState('');
  const [logoutError, setLogoutError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const logoutRunning = useRef(false);
  const [cameraError, setCameraError] = useState(false);
  const [wechselError, setWechselError] = useState(false);
  const wechselLaeuft = useRef(false);
  const geladen = useDoc<Abenteuer>(abenteuerId);
  const abenteuer = geladen?.doc.type === 'abenteuer' && (geladen.data.system === 'dsa5' || geladen.data.system === 'dnd2024') ? geladen : null;
  const system = abenteuer?.data.system ?? null;
  const sitzung = useAktiveSitzung(abenteuer?.id ?? null);
  const heldenIds = useLive(async () => system ? (await accountStore.docs.where('type').equals('held').toArray()).filter((d) => !d.deleted && d.system === system).map((d) => d.id) : [], [accountStore.name, system], [] as string[]);
  const kameraRef = useRef({ sitzungId: null as string | null, heldenIds: [] as string[], abenteuerId: undefined as string | undefined });
  kameraRef.current = { sitzungId: sitzung?.id ?? null, heldenIds, abenteuerId: abenteuer?.id };

  useEffect(() => {
    let active = true;
    void initialisiereKamera(accountStore)
      .then(() => { if (active) kameraKontext(kameraRef.current.sitzungId, kameraRef.current.heldenIds, kameraRef.current.abenteuerId); })
      .catch(() => { if (active) setCameraError(true); });
    return () => { active = false; stopKamera(); };
  }, [accountStore]);

  useEffect(() => { kameraKontext(sitzung?.id ?? null, heldenIds, abenteuer?.id); }, [sitzung?.id, heldenIds, abenteuer?.id]);

  // Theme: das des gewählten Abenteuers, sonst die eigene Einstellung.
  const effectiveTheme = abenteuer?.data.themeId ?? themeId;
  useEffect(() => {
    applyTheme(THEMES.find((t) => t.id === effectiveTheme) ?? THEMES[0]!);
  }, [effectiveTheme]);

  // Gelöschtes Abenteuer abwählen.
  useEffect(() => {
    if (geladen !== undefined && !abenteuer && abenteuerId) {
      stopKamera();
      void stopRecording().catch(() => setWechselError(true));
      localStorage.removeItem(selectionKey);
      setAbenteuerIdState(null);
      setSection('uebersicht');
    }
  }, [geladen, abenteuer, abenteuerId, selectionKey]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const runSync = useCallback(async () => {
    if (!navigator.onLine || accountStore.syncSignal.aborted) return;
    try {
      await syncDocuments(accountStore);
      await syncLibrary(accountStore);
      setSyncError('');
    } catch (error) {
      if (!accountStore.syncSignal.aborted) setSyncError(error instanceof LibraryUploadError
        ? (locale === 'de' ? 'Diese Bibliothekseinträge bleiben lokal und brauchen eine Korrektur: ' : 'These library entries are kept locally and need correction: ')
          + error.failures.map((entry) => `${entry.name} (HTTP ${entry.status})`).join(', ')
        : locale === 'de' ? 'Abgleich nicht möglich. Lokale Änderungen bleiben auf diesem Gerät und werden erneut gesendet, sobald der Server erreichbar und die Anmeldung gültig ist.' : 'Sync unavailable. Local changes stay on this device and will be retried when the server is reachable and the session is valid.');
    }
  }, [accountStore, locale]);

  // Lokale Änderungen kurz nach dem Speichern abgleichen.
  useEffect(() => {
    if (pending === 0 || !online || !user) return;
    const timer = setTimeout(() => void runSync(), 3000);
    return () => clearTimeout(timer);
  }, [pending, online, user, runSync]);

  useEffect(() => {
    const on = () => {
      setOnline(true);
      void runSync();
    };
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, [runSync]);

  useEffect(() => {
    if (!user) return;
    void runSync();
    const timer = setInterval(() => void runSync(), 60_000);
    return () => clearInterval(timer);
  }, [user, runSync, accountStore]);

  // Der Wechsel ist zentral: Eine Aufnahme darf nicht heimlich dem nächsten Abenteuer
  // folgen. Spielabend und Kampf bleiben gespeichert und können später fortgesetzt werden.
  const wechsel = async (id: string | null) => {
    if (wechselLaeuft.current || logoutRunning.current) return;
    wechselLaeuft.current = true;
    setWechselError(false);
    try {
      await flushAutosaves(accountStore);
      if (id === abenteuerId) { setSection(id && system ? 'abenteuer' : 'uebersicht'); return; }
      if (id) {
        const next = await accountStore.docs.get(id);
        if (!next || next.deleted || next.type !== 'abenteuer' || (next.data.system !== 'dsa5' && next.data.system !== 'dnd2024')) return;
      }
      if (getRecordingState().status !== 'idle' || getKameraSnapshot().wuerfe.length) {
        const text = locale === 'de'
          ? 'Abenteuer wechseln oder schließen? Die laufende Aufnahme wird gespeichert und gestoppt. Unbestätigte Kamerawürfe werden verworfen. Der Spielabend bleibt erhalten.'
          : 'Switch or close adventure? The current recording is saved and stopped. Unconfirmed camera rolls are discarded. The game session is retained.';
        if (!window.confirm(text)) return;
      }
      await stopRecording();
      if (accountStore.syncSignal.aborted) return;
      stopKamera();
      kameraKontext(null, []);
      if (id) localStorage.setItem(selectionKey, id);
      else localStorage.removeItem(selectionKey);
      setAbenteuerIdState(id);
      setSection(id ? 'abenteuer' : 'uebersicht');
    } catch { setWechselError(true); }
    finally { wechselLaeuft.current = false; }
  };

  const ctx = {
    user,
    locale,
    setLocale: (l: Locale) => {
      localStorage.setItem('wuerfelchronist.locale', l);
      setLocaleState(l);
    },
    themeId,
    setThemeId: (id: string) => {
      localStorage.setItem('wuerfelchronist.theme', id);
      setThemeIdState(id);
    },
    online,
    pending,
    loggingOut,
    abenteuerId: abenteuer?.id ?? null,
    abenteuerSystem: system,
    setAbenteuerId: (id: string | null) => { void wechsel(id); },
    section: erlaubterBereich(section, system),
    go: (next: Section) => {
      if (logoutRunning.current || wechselLaeuft.current) return;
      void flushAutosaves(accountStore)
        .then(() => {
          if (!logoutRunning.current && !wechselLaeuft.current && !accountStore.syncSignal.aborted) {
            setWechselError(false);
            setSection(erlaubterBereich(next, system));
          }
        })
        .catch(() => setWechselError(true));
    },
    logout: () => {
      if (logoutRunning.current || wechselLaeuft.current) return;
      logoutRunning.current = true;
      setLoggingOut(true);
      setLogoutError('');
      void (async () => {
        await flushAutosaves(accountStore);
        // Final audio chunks must finish in the old account before another store is selected.
        await stopRecording();
        stopKamera();
        accountStore.pauseSync();
        onLogout(await signOut(user.id));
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
  return (
    <AppContext.Provider value={ctx}>
      {syncError && <p className="warn" role="status">{syncError}</p>}
      {logoutError && <p className="error" role="alert">{logoutError}</p>}
      <SpeicherStatus db={accountStore} />
      {cameraError && <p className="error" role="alert">{locale === 'de' ? 'Die lokalen Einstellungen der Würfelkamera konnten nicht geladen werden. Bitte die Seite neu laden.' : 'Local dice-camera settings could not be loaded. Please reload the page.'}</p>}
      {wechselError && <p className="error" role="alert">{locale === 'de' ? 'Die Ansicht konnte nicht gewechselt werden. Prüfe, ob lokale Änderungen und die Aufnahme vollständig gespeichert wurden.' : 'The view could not be changed. Check whether local changes and the recording were fully saved.'}</p>}
      <Shell abenteuer={abenteuer} />
    </AppContext.Provider>
  );
}

function Shell({ abenteuer }: { abenteuer: Doc<Abenteuer> | null }) {
  const { t, user, online, pending, section: requestedSection, go: setSection, locale, logout, loggingOut } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const system = abenteuer?.data.system ?? null;
  const section = erlaubterBereich(requestedSection, system);
  const previousSection = useRef(section);
  const kampagne = useDoc<Kampagne>(abenteuer?.doc.parentId ?? null);
  const primary: Section[] = abenteuer ? ['uebersicht', 'abenteuer', 'spieltisch', 'logbuch'] : ['uebersicht'];
  const preparation: Section[] = ['bibliothek', 'begegnungen', 'helden', 'wuerfelkamera'];
  useEffect(() => {
    if (previousSection.current === section) return;
    previousSection.current = section;
    setMenuOpen(false);
    mainRef.current?.focus({ preventScroll: true });
  }, [section]);
  const navigate = (next: Section) => {
    setSection(next);
    if (next === section) { setMenuOpen(false); mainRef.current?.focus({ preventScroll: true }); }
  };
  const navigationItem = (s: Section) => (
    <button key={s} type="button" className="item" aria-current={s === section ? 'page' : undefined} onClick={() => navigate(s)}>{t(`nav.${s}` as UiKey)}</button>
  );
  return (
    <div className="shell">
      <a className="skip-link" href="#arbeitsbereich">{locale === 'de' ? 'Zum Inhalt' : 'Skip to content'}</a>
      <nav className="nav" aria-label={locale === 'de' ? 'Hauptnavigation' : 'Main navigation'} inert={loggingOut} onKeyDown={(event) => {
        if (event.key === 'Escape' && menuOpen && event.currentTarget.contains(event.target as Node)) { setMenuOpen(false); menuRef.current?.focus(); }
      }}>
        <div className="nav-header">
          <div className="brand"><ZeichenKlein size={24} /><span>{APP_NAME[locale]}</span></div>
          <button ref={menuRef} type="button" className="nav-toggle" aria-expanded={menuOpen} aria-controls="navigation-bereiche" onClick={() => setMenuOpen(!menuOpen)}>{locale === 'de' ? 'Bereiche' : 'Sections'}</button>
        </div>
        <div className="nav-live"><AufnahmeStatus />{abenteuer && <KameraStatus />}</div>
        <div id="navigation-bereiche" className="nav-body" data-open={menuOpen}>
          <button type="button" className="nav-abenteuer" onClick={() => navigate(abenteuer ? 'abenteuer' : 'uebersicht')}>
            {abenteuer ? <>
              <span className="nav-kampagne">{kampagne?.data.name ?? ''} · {abenteuer.data.system === 'dsa5' ? 'DSA5' : 'D&D 2024'}</span>
              <strong>{abenteuer.data.name}</strong>
            </> : <span>{t('nav.keinAbenteuer')}</span>}
          </button>
          <div className="nav-links">
            {primary.map(navigationItem)}
            {abenteuer && <details className="nav-preparation" open={preparation.includes(section) || undefined}>
              <summary>{t('nav.vorbereitung')}</summary>
              <div>{preparation.map(navigationItem)}</div>
            </details>}
          </div>
          <div className="nav-footer">
            <div className="status" role="status">
              <span className="connection-state" data-online={online}>{online ? t('status.online') : t('status.offline')}</span>
              <div>{pending > 0 ? t('status.wartend', { n: pending }) : t('status.synchron')}</div>
              <KonflikteKnopf />
            </div>
            {navigationItem('einstellungen')}
            <div className="nav-account"><span>{user.username}</span><button type="button" className="quiet-action" onClick={logout} disabled={loggingOut}>{t('einst.abmelden')}</button></div>
          </div>
        </div>
      </nav>
      <main ref={mainRef} id="arbeitsbereich" className="main" tabIndex={-1} inert={loggingOut}>
        {section === 'uebersicht' ? <Uebersicht /> : section === 'einstellungen' ? <SettingsView /> : abenteuer && system ? (
          <AbenteuerBereich key={`${abenteuer.id}:${system}`} section={section} system={system} />
        ) : <Uebersicht />}
      </main>
    </div>
  );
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
