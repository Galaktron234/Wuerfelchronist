import { useApp } from '../lib/app-context';
import { THEMES, themeContrastProblems } from '../lib/themes';

export function SettingsView() {
  const { t, themeId, setThemeId, locale, setLocale, logout, user } = useApp();
  const current = THEMES.find((th) => th.id === themeId) ?? THEMES[0]!;
  const problems = themeContrastProblems(current);
  return (
    <>
      <h1>{t('einst.titel')}</h1>
      <section className="panel" aria-labelledby="theme-h">
        <h2 id="theme-h">{t('einst.theme')}</h2>
        <div role="radiogroup" aria-labelledby="theme-h" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12, marginTop: 12 }}>
          {THEMES.map((th) => (
            <button
              key={th.id}
              type="button"
              role="radio"
              aria-checked={th.id === themeId}
              onClick={() => setThemeId(th.id)}
              style={{
                textAlign: 'left',
                padding: 0,
                height: 'auto',
                overflow: 'hidden',
                borderWidth: th.id === themeId ? 3 : 1,
                borderColor: th.id === themeId ? 'var(--accent)' : 'var(--line)',
                color: 'var(--ink)',
                background: 'var(--panel)',
              }}
            >
              <span style={{ display: 'flex', gap: 6, padding: 10, background: th.bg }} aria-hidden="true">
                {[th.panel, th.accent, th.ink].map((c) => (
                  <span key={c} style={{ width: 26, height: 26, borderRadius: 6, background: c, border: `1px solid ${th.line}` }} />
                ))}
              </span>
              <span style={{ display: 'block', padding: '8px 10px' }}>
                <strong style={{ fontFamily: th.headFont }}>{th.name}</strong>
                <br />
                <span className="muted" style={{ fontSize: 12, fontWeight: 400 }}>
                  {th.description}
                </span>
              </span>
            </button>
          ))}
        </div>
        <p className={problems.length ? 'error' : 'ok'} style={{ marginTop: 12 }}>
          {problems.length ? t('einst.kontrastProblem', { liste: problems.join(', ') }) : t('einst.kontrast')}
        </p>
      </section>
      <section className="panel row">
        <label className="field">
          {t('einst.sprache')}
          <select value={locale} onChange={(e) => setLocale(e.target.value === 'en' ? 'en' : 'de')}>
            <option value="de">Deutsch</option>
            <option value="en">English</option>
          </select>
        </label>
        <span className="grow" />
        <span className="muted">{user.displayName}</span>
        <button type="button" onClick={logout}>
          {t('einst.abmelden')}
        </button>
      </section>
    </>
  );
}
