import type { Locale } from '@wuerfelchronist/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, type User } from './lib/api';
import { AppContext, erlaubterBereich, sichtbareBereiche, useApp, type Section } from './lib/app-context';
import { APP_NAME, ZeichenKlein } from './marke';
import { useDoc, useLive, type Doc } from './lib/docs';
import type { Abenteuer, Kampagne } from '@wuerfelchronist/shared';
import { AbenteuerView, Uebersicht } from './views/Abenteuer';
import { KonflikteKnopf } from './views/Konflikte';
import { BegegnungenView } from './views/Begegnungen';
import { SpieltischView } from './views/Spieltisch';
import { LogbuchView } from './views/Logbuch';
import { type UiKey } from './lib/i18n';
import { activateAccountStore, rememberUser, rememberedUser, store } from './lib/store';
import { getRecordingState, stopRecording } from './lib/aufnahme';
import { syncDocuments, syncLibrary } from './lib/sync';
import { applyTheme, THEMES } from './lib/themes';
import { LibraryView } from './views/Library';
import { LoginView } from './views/Login';
import { SettingsView } from './views/Settings';
import { HeroesView } from './views/Heroes';
import { AufnahmeStatus } from './views/Aufnahme';
import { KameraStatus, WuerfelKameraView } from './views/WuerfelKamera';
import { getKameraSnapshot, initialisiereKamera, kameraKontext, stopKamera } from './lib/wuerfel/laufzeit';
import { useAktiveSitzung } from './lib/kampf';


export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [error, setError] = useState('');
  const locale: Locale = localStorage.getItem('wuerfelchronist.locale') === 'en' ? 'en' : 'de';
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
  const selectionKey = `wuerfelchronist.${user.id}.abenteuer`;
  const [locale, setLocaleState] = useState<Locale>(() => (localStorage.getItem('wuerfelchronist.locale') === 'en' ? 'en' : 'de'));
  const [themeId, setThemeIdState] = useState(() => localStorage.getItem('wuerfelchronist.theme') ?? 'aventurien');
  const [online, setOnline] = useState(navigator.onLine);
  const pending = useLive(() => accountStore.pendingCount(), [accountStore.name], 0);
  const [abenteuerId, setAbenteuerIdState] = useState<string | null>(() => localStorage.getItem(selectionKey));
  const [section, setSection] = useState<Section>(() => (localStorage.getItem(selectionKey) ? 'spieltisch' : 'uebersicht'));
  const [syncError, setSyncError] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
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
    void runSync();
    const timer = setInterval(() => void runSync(), 60_000);
    return () => clearInterval(timer);
  }, [user, runSync, accountStore]);

  // Der Wechsel ist zentral: Eine Aufnahme darf nicht heimlich dem nächsten Abenteuer
  // folgen. Spielabend und Kampf bleiben gespeichert und können später fortgesetzt werden.
  const wechsel = async (id: string | null) => {
    if (wechselLaeuft.current) return;
    if (id === abenteuerId) { setSection(id && system ? 'abenteuer' : 'uebersicht'); return; }
    wechselLaeuft.current = true;
    setWechselError(false);
    try {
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
    abenteuerId: abenteuer?.id ?? null,
    abenteuerSystem: system,
    setAbenteuerId: (id: string | null) => { void wechsel(id); },
    section: erlaubterBereich(section, system),
    go: (next: Section) => setSection(erlaubterBereich(next, system)),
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
      {syncError && <p className="warn" role="status">{locale === 'de' ? 'Abgleich nicht möglich. Lokale Änderungen bleiben auf diesem Gerät und werden erneut gesendet, sobald der Server erreichbar und die Anmeldung gültig ist.' : 'Sync unavailable. Local changes stay on this device and will be retried when the server is reachable and the session is valid.'}</p>}
      {logoutError && <p className="error" role="alert">{locale === 'de' ? 'Die Aufnahme konnte noch nicht vollständig gespeichert werden. Bitte vor dem Abmelden erneut stoppen.' : 'The recording could not be fully saved yet. Please stop it again before signing out.'}</p>}
      {cameraError && <p className="error" role="alert">{locale === 'de' ? 'Die lokalen Einstellungen der Würfelkamera konnten nicht geladen werden. Bitte die Seite neu laden.' : 'Local dice-camera settings could not be loaded. Please reload the page.'}</p>}
      {wechselError && <p className="error" role="alert">{locale === 'de' ? 'Der Abenteuerwechsel ist fehlgeschlagen. Prüfe, ob die Aufnahme vollständig gespeichert wurde.' : 'Switching adventures failed. Check whether the recording was fully saved.'}</p>}
      <Shell abenteuer={abenteuer} />
    </AppContext.Provider>
  );
}

function Shell({ abenteuer }: { abenteuer: Doc<Abenteuer> | null }) {
  const { t, online, pending, section: requestedSection, go: setSection, locale } = useApp();
  const system = abenteuer?.data.system ?? null;
  const section = erlaubterBereich(requestedSection, system);
  const kampagne = useDoc<Kampagne>(abenteuer?.doc.parentId ?? null);
  return (
    <div className="shell">
      <nav className="nav" aria-label="Hauptnavigation">
        <div className="brand">
          <ZeichenKlein size={30} />
          <span>{APP_NAME[locale]}</span>
        </div>
        <button type="button" className="nav-abenteuer" onClick={() => setSection(abenteuer ? 'abenteuer' : 'uebersicht')}>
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
          {sichtbareBereiche(system).map((s) => (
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
          {abenteuer && <KameraStatus />}
        </div>
      </nav>
      <main className="main">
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
