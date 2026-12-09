import type { Locale } from '@slz/shared';
import { useCallback, useEffect, useState } from 'react';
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
import { store } from './lib/store';
import { syncDocuments, syncLibrary } from './lib/sync';
import { applyTheme, THEMES } from './lib/themes';
import { LibraryView } from './views/Library';
import { LoginView } from './views/Login';
import { SettingsView } from './views/Settings';
import { HeroesView } from './views/Heroes';


export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [locale, setLocaleState] = useState<Locale>(() => (localStorage.getItem('slz.locale') === 'en' ? 'en' : 'de'));
  const [themeId, setThemeIdState] = useState(() => localStorage.getItem('slz.theme') ?? 'aventurien');
  const [online, setOnline] = useState(navigator.onLine);
  const pending = useLive(() => store.pendingCount(), [], 0);
  const [abenteuerId, setAbenteuerIdState] = useState<string | null>(() => localStorage.getItem('slz.abenteuer'));
  const [section, setSection] = useState<Section>(() => (localStorage.getItem('slz.abenteuer') ? 'spieltisch' : 'abenteuer'));
  const abenteuer = useDoc<Abenteuer>(abenteuerId);

  // Theme: das des gewählten Abenteuers, sonst die eigene Einstellung.
  const effectiveTheme = abenteuer?.data.themeId ?? themeId;
  useEffect(() => {
    applyTheme(THEMES.find((t) => t.id === effectiveTheme) ?? THEMES[0]!);
  }, [effectiveTheme]);

  // Gelöschtes Abenteuer abwählen.
  useEffect(() => {
    if (abenteuer === null && abenteuerId) {
      localStorage.removeItem('slz.abenteuer');
      setAbenteuerIdState(null);
    }
  }, [abenteuer, abenteuerId]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    api<{ user: User }>('/api/auth/me')
      .then((r) => setUser(r.user))
      .catch(async (e: unknown) => {
        // Offline: zuletzt angemeldetes Konto aus dem lokalen Speicher nutzen.
        if (!(e instanceof ApiError)) {
          const cached = await store.getMeta<string>('user', '');
          setUser(cached ? (JSON.parse(cached) as User) : null);
        } else setUser(null);
      });
  }, []);

  const runSync = useCallback(async () => {
    if (!navigator.onLine) return;
    try {
      await syncDocuments(store);
      await syncLibrary(store);
    } catch {
      /* nächster Versuch beim nächsten Anlass */
    }
  }, []);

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
    void store.setMeta('user', JSON.stringify(user));
    void runSync();
    const timer = setInterval(() => void runSync(), 60_000);
    return () => clearInterval(timer);
  }, [user, runSync]);

  if (user === undefined) return <div className="center muted">…</div>;
  if (user === null) return <LoginView locale={locale} onLogin={setUser} />;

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
      if (id) localStorage.setItem('slz.abenteuer', id);
      else localStorage.removeItem('slz.abenteuer');
      setAbenteuerIdState(id);
    },
    section,
    go: setSection,
    logout: () => {
      void api('/api/auth/logout', { method: 'POST' }).finally(async () => {
        await store.setMeta('user', '');
        setUser(null);
      });
    },
  };
  return (
    <AppContext.Provider value={ctx}>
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
        </div>
      </nav>
      <main className="main">
        {section === 'bibliothek' ? <LibraryView /> : section === 'helden' ? <HeroesView /> : section === 'abenteuer' ? <AbenteuerView /> : section === 'begegnungen' ? <BegegnungenView /> : section === 'spieltisch' ? <SpieltischView /> : section === 'logbuch' ? <LogbuchView /> : section === 'einstellungen' ? <SettingsView /> : <Placeholder title={t(`nav.${section}` as UiKey)} />}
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

