import type { Locale } from '@slz/shared';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type User } from './lib/api';
import { AppContext, useApp } from './lib/app-context';
import { tr, type UiKey } from './lib/i18n';
import { store } from './lib/store';
import { syncDocuments, syncLibrary } from './lib/sync';
import { applyTheme, THEMES } from './lib/themes';
import { LibraryView } from './views/Library';
import { LoginView } from './views/Login';
import { SettingsView } from './views/Settings';
import { HeroesView } from './views/Heroes';

const SECTIONS = ['spieltisch', 'abenteuer', 'bibliothek', 'begegnungen', 'helden', 'logbuch', 'vorbereitung', 'einstellungen'] as const;
type Section = (typeof SECTIONS)[number];

export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [locale, setLocaleState] = useState<Locale>(() => (localStorage.getItem('slz.locale') === 'en' ? 'en' : 'de'));
  const [themeId, setThemeIdState] = useState(() => localStorage.getItem('slz.theme') ?? 'aventurien');
  const [online, setOnline] = useState(navigator.onLine);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    applyTheme(THEMES.find((t) => t.id === themeId) ?? THEMES[0]!);
  }, [themeId]);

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
    setPending(await store.pendingCount());
  }, []);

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
  const { t, online, pending } = useApp();
  const [section, setSection] = useState<Section>('bibliothek');
  return (
    <div className="shell">
      <nav className="nav" aria-label="Hauptnavigation">
        <div className="brand">SL-Zentrale</div>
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
        </div>
      </nav>
      <main className="main">
        {section === 'bibliothek' ? <LibraryView /> : section === 'helden' ? <HeroesView /> : section === 'einstellungen' ? <SettingsView /> : <Placeholder title={t(`nav.${section}` as UiKey)} />}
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

