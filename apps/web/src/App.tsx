import type { Locale } from '@slz/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, type User } from './lib/api';
import { AppContext, SECTIONS, useApp, type Section } from './lib/app-context';
import { APP_NAME, ZeichenKlein } from './marke';
import { useDoc, useLive } from './lib/docs';
import type { Abenteuer, Kampagne } from '@slz/shared';
import { AbenteuerView } from './views/Abenteuer';
import { KonflikteKnopf } from './views/Konflikte';
import { BegegnungenView } from './views/Begegnungen';
import { SpieltischView } from './views/Spieltisch';
import { LogbuchView } from './views/Logbuch';
import { type UiKey } from './lib/i18n';
import { activateAccountStore, legacyRecoveryCount, rememberUser, rememberedUser, store } from './lib/store';
import { legacyExportieren } from './lib/austausch';
import { stopRecording } from './lib/aufnahme';
import { syncDocuments, syncLibrary } from './lib/sync';
import { applyTheme, THEMES } from './lib/themes';
import { LibraryView } from './views/Library';
import { LoginView } from './views/Login';
import { SettingsView } from './views/Settings';
import { HeroesView } from './views/Heroes';
import { AufnahmeStatus } from './views/Aufnahme';
import { KameraStatus, WuerfelKameraView } from './views/WuerfelKamera';
import { initialisiereKamera, kameraKontext, stopKamera } from './lib/wuerfel/laufzeit';
import { useAktiveSitzung } from './lib/kampf';


export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [error, setError] = useState('');
  const locale: Locale = localStorage.getItem('slz.locale') === 'en' ? 'en' : 'de';
  const login = useCallback(async (next: User) => {
    stopKamera();
    await stopRecording();
    await activateAccountStore(next.id);
    await rememberUser(JSON.stringify(next));
    setError('');
    setUser(next);
  }, []);
  useEffect(() => {
    let active = true;
    const load = async () => {
      let next: User | null = null;
      try { next = (await api<{ user: User }>('/api/auth/me')).user; }
      catch (e) {
        if (!(e instanceof ApiError)) {
          const cached = await rememberedUser();
          try { next = cached ? JSON.parse(cached) as User : null; } catch { next = null; }
        }
      }
      if (!active) return;
      if (next) await login(next);
      else setUser(null);
    };
    void load().catch(() => setError(locale === 'de' ? 'Der lokale Speicher konnte nicht geöffnet werden.' : 'The local store could not be opened.'));
    return () => { active = false; };
  }, [login, locale]);
  if (error) return <div className="center error" role="alert">{error}</div>;
  if (user === undefined) return <div className="center muted">…</div>;
  if (user === null) return <LoginView locale={locale} onLogin={(next) => {
    void login(next).catch(() => setError(locale === 'de' ? 'Der lokale Speicher konnte nicht geöffnet werden.' : 'The local store could not be opened.'));
  }} />;
  // Remount every live query and editor when the account changes.
  return <AccountApp key={user.id} user={user} onLogout={() => setUser(null)} />;
}

function AccountApp({ user, onLogout }: { user: User; onLogout(): void }) {
  const [accountStore] = useState(() => store);
  const selectionKey = `slz.${user.id}.abenteuer`;
  const [locale, setLocaleState] = useState<Locale>(() => (localStorage.getItem('slz.locale') === 'en' ? 'en' : 'de'));
  const [themeId, setThemeIdState] = useState(() => localStorage.getItem('slz.theme') ?? 'aventurien');
  const [online, setOnline] = useState(navigator.onLine);
  const pending = useLive(() => accountStore.pendingCount(), [accountStore.name], 0);
  const legacyCount = useLive(legacyRecoveryCount, [accountStore.name], 0);
  const [abenteuerId, setAbenteuerIdState] = useState<string | null>(() => localStorage.getItem(selectionKey));
  const [section, setSection] = useState<Section>(() => (localStorage.getItem(selectionKey) ? 'spieltisch' : 'abenteuer'));
  const [syncError, setSyncError] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const abenteuer = useDoc<Abenteuer>(abenteuerId);
  const sitzung = useAktiveSitzung(abenteuerId);
  const sitzungRef = useRef<string | null>(null);
  sitzungRef.current = sitzung?.id ?? null;

  useEffect(() => {
    let active = true;
    void initialisiereKamera(accountStore)
      .then(() => { if (active) kameraKontext(sitzungRef.current); })
      .catch(() => { if (active) setCameraError(true); });
    return () => { active = false; stopKamera(); };
  }, [accountStore]);

  useEffect(() => { kameraKontext(sitzung?.id ?? null); }, [sitzung?.id]);

  // Theme: das des gewählten Abenteuers, sonst die eigene Einstellung.
  const effectiveTheme = abenteuer?.data.themeId ?? themeId;
  useEffect(() => {
    applyTheme(THEMES.find((t) => t.id === effectiveTheme) ?? THEMES[0]!);
  }, [effectiveTheme]);

  // Gelöschtes Abenteuer abwählen.
  useEffect(() => {
    if (abenteuer === null && abenteuerId) {
      localStorage.removeItem(selectionKey);
      setAbenteuerIdState(null);
    }
  }, [abenteuer, abenteuerId, selectionKey]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const runSync = useCallback(async () => {
    if (!navigator.onLine || accountStore.syncSignal.aborted) return;
    try {
      await syncDocuments(accountStore);
      await syncLibrary(accountStore);
      setSyncError(false);
    } catch {
      if (!accountStore.syncSignal.aborted) setSyncError(true);
    }
  }, [accountStore]);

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
    void accountStore.setMeta('user', JSON.stringify(user));
    void runSync();
    const timer = setInterval(() => void runSync(), 60_000);
    return () => clearInterval(timer);
  }, [user, runSync, accountStore]);

  const ctx = {
    user,
    locale,
    setLocale: (l: Locale) => {
      localStorage.setItem('slz.locale', l);
      setLocaleState(l);
    },
    themeId,
    setThemeId: (id: string) => {
      localStorage.setItem('slz.theme', id);
      setThemeIdState(id);
    },
    online,
    pending,
    abenteuerId,
    setAbenteuerId: (id: string | null) => {
      if (id) localStorage.setItem(selectionKey, id);
      else localStorage.removeItem(selectionKey);
      setAbenteuerIdState(id);
    },
    section,
    go: setSection,
    logout: () => {
      void (async () => {
        stopKamera();
        // Final audio chunks must finish in the old account before another store is selected.
        await stopRecording();
        accountStore.pauseSync();
        await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
        await rememberUser('');
        onLogout();
      })().catch(() => setLogoutError(true));
    },
  };
  return (
    <AppContext.Provider value={ctx}>
      {legacyCount > 0 && <div className="warn" role="status">
        <p>{locale === 'de'
          ? `${legacyCount} ältere lokale Dokumente konnten keinem Konto sicher zugeordnet werden. Sie bleiben unverändert auf diesem Gerät und werden nicht automatisch hochgeladen.`
          : `${legacyCount} older local documents could not be assigned to an account safely. They remain unchanged on this device and will not be uploaded automatically.`}</p>
        {user.isAdmin ? <>
          <p>{locale === 'de' ? 'Der Geräte-Rettungsexport kann Altbestände mehrerer hier verwendeter Konten enthalten. Er enthält Dokumente und eigene Werteblöcke; Audioaufnahmen bleiben unverändert lokal.' : 'The device recovery export may contain older data from several accounts used here. It contains documents and own stat blocks; audio recordings remain unchanged on this device.'}</p>
          <button type="button" onClick={() => void legacyExportieren()}>{locale === 'de' ? 'Geräte-Rettungsexport herunterladen' : 'Download device recovery export'}</button>
        </> : <p>{locale === 'de' ? 'Ein Administrator kann auf diesem Gerät einen Rettungsexport herunterladen.' : 'An administrator can download a recovery export on this device.'}</p>}
      </div>}
      {syncError && <p className="warn" role="status">{locale === 'de' ? 'Abgleich nicht möglich. Lokale Änderungen bleiben auf diesem Gerät und werden erneut gesendet, sobald der Server erreichbar und die Anmeldung gültig ist.' : 'Sync unavailable. Local changes stay on this device and will be retried when the server is reachable and the session is valid.'}</p>}
      {logoutError && <p className="error" role="alert">{locale === 'de' ? 'Die Aufnahme konnte noch nicht vollständig gespeichert werden. Bitte vor dem Abmelden erneut stoppen.' : 'The recording could not be fully saved yet. Please stop it again before signing out.'}</p>}
      {cameraError && <p className="error" role="alert">{locale === 'de' ? 'Die lokalen Einstellungen der Würfelkamera konnten nicht geladen werden. Bitte die Seite neu laden.' : 'Local dice-camera settings could not be loaded. Please reload the page.'}</p>}
      <Shell />
    </AppContext.Provider>
  );
}

function Shell() {
  const { t, online, pending, section, go: setSection, abenteuerId, locale } = useApp();
  const abenteuer = useDoc<Abenteuer>(abenteuerId);
  const kampagne = useDoc<Kampagne>(abenteuer?.doc.parentId ?? null);
  return (
    <div className="shell">
      <nav className="nav" aria-label="Hauptnavigation">
        <div className="brand">
          <ZeichenKlein size={30} />
          <span>{APP_NAME[locale]}</span>
        </div>
        <button type="button" className="nav-abenteuer" onClick={() => setSection('abenteuer')}>
          {abenteuer ? (
            <>
              <span className="nav-kampagne">{kampagne?.data.name ?? ''} · {abenteuer.data.system === 'dsa5' ? 'DSA5' : 'D&D 2024'}</span>
              <strong>{abenteuer.data.name}</strong>
            </>
          ) : (
            <span>{t('nav.keinAbenteuer')}</span>
          )}
        </button>
        <div>
          {SECTIONS.map((s) => (
            <button key={s} type="button" className="item" aria-current={s === section ? 'page' : undefined} onClick={() => setSection(s)}>
              {t(`nav.${s}` as UiKey)}
            </button>
          ))}
        </div>
        <div className="status" role="status">
          <strong>{online ? t('status.online') : t('status.offline')}</strong>
          <div>{pending > 0 ? t('status.wartend', { n: pending }) : t('status.synchron')}</div>
          <KonflikteKnopf />
          <AufnahmeStatus />
          <KameraStatus />
        </div>
      </nav>
      <main className="main">
        {section === 'bibliothek' ? <LibraryView /> : section === 'helden' ? <HeroesView /> : section === 'wuerfelkamera' ? <WuerfelKameraView /> : section === 'abenteuer' ? <AbenteuerView /> : section === 'begegnungen' ? <BegegnungenView /> : section === 'spieltisch' ? <SpieltischView /> : section === 'logbuch' ? <LogbuchView /> : section === 'einstellungen' ? <SettingsView /> : <Placeholder title={t(`nav.${section}` as UiKey)} />}
      </main>
    </div>
  );
}

function Placeholder({ title }: { title: string }) {
  const { t } = useApp();
  return (
    <section className="panel">
      <h1>{title}</h1>
      <p className="muted">{t('bald')}</p>
    </section>
  );
}

