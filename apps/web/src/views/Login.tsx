import type { Locale } from '@wuerfelchronist/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, type User } from '../lib/api';
import { tr } from '../lib/i18n';
import { APP_NAME, APP_UNTERTITEL } from '../marke';
import { beforeLogin } from '../lib/session';

export function LoginView({ locale, onLogin }: { locale: Locale; onLogin(u: User): void }) {
  const [needsSetup, setNeedsSetup] = useState(false);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const t = (k: Parameters<typeof tr>[1]) => tr(locale, k);

  useEffect(() => {
    api<{ needsSetup: boolean }>('/api/setup')
      .then((r) => setNeedsSetup(r.needsSetup))
      .catch(() => undefined);
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await beforeLogin();
      if (needsSetup) await api('/api/setup', { method: 'POST', body: { username, displayName, password } });
      const r = await api<{ user: User }>('/api/auth/login', { method: 'POST', body: { username, password } });
      onLogin(r.user);
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'abmeldung-ausstehend'
        ? locale === 'de' ? 'Die vorherige Abmeldung beim Server steht noch aus. Bitte die Verbindung prüfen und erneut versuchen.' : 'The previous server sign-out is still pending. Check the connection and try again.'
        : err instanceof ApiError && err.status === 429 ? t('login.gesperrt') : t('login.falsch'));
    } finally { setBusy(false); }
  }

  return (
    <main className="auth-page">
      <div className="auth-layout">
        <header className="auth-intro">
          <p className="auth-eyebrow">DSA5 / D&amp;D 2024</p>
          <h1 className="auth-wordmark">{APP_NAME[locale]}</h1>
          <p className="auth-lead">{APP_UNTERTITEL[locale]}</p>
          <p className="auth-description">{locale === 'de'
            ? 'Abenteuer, Begegnungen und Notizen an einem Ort. Betrieben auf deinem eigenen Server.'
            : 'Adventures, encounters and notes in one place. Hosted on your own server.'}</p>
        </header>
        <section className="auth-access" aria-labelledby="auth-heading">
          <form className="auth-form" onSubmit={submit} aria-labelledby="auth-heading" aria-busy={busy}>
            <h2 id="auth-heading">{needsSetup ? t('setup.titel') : t('login.titel')}</h2>
            <p className="auth-form-note">{needsSetup ? t('setup.text') : locale === 'de'
              ? 'Melde dich mit deinem Spielleiterkonto an.'
              : 'Sign in with your game master account.'}</p>
            <label className="field">
              {t('login.name')}
              <input autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} required />
            </label>
            {needsSetup && (
              <label className="field">
                {t('setup.anzeigename')}
                <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
              </label>
            )}
            <label className="field">
              {t('login.passwort')}
              <input
                type="password"
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
                minLength={needsSetup ? 10 : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="primary auth-submit" type="submit" disabled={busy}>
              {needsSetup ? t('setup.los') : t('login.los')}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
