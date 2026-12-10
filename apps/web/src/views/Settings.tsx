import { useState } from 'react';
import type { Austausch } from '@wuerfelchronist/shared';
import { useApp } from '../lib/app-context';
import { backupEinspielen, backupExportieren, dateiLesen } from '../lib/austausch';
import { THEMES, themeContrastProblems } from '../lib/themes';
import { fmt, useT } from './ui';
import { Verwaltung } from './Verwaltung';

const B = {
  de: {
    titel: 'Datensicherung', erklaerung: 'Alle deine Kampagnen, Abenteuer, Helden, Logbücher und eigenen Werteblöcke als eine Datei. Audioaufnahmen bleiben auf diesem Gerät.',
    herunterladen: 'Backup herunterladen', einspielen: 'Backup einspielen (.wuerfelchronist.json)', ueberschreiben: 'Vorhandene Einträge mit dem Stand aus dem Backup überschreiben',
    pruefen: '„{titel}“ vom {datum}: {n} Einträge.', los: 'Einspielen', abbrechen: 'Abbrechen', fertig: 'Eingespielt: {n} Einträge, {u} schon vorhanden und übersprungen.',
    fehlerJson: 'Die Datei ist kein gültiges JSON.', fehlerFormat: 'Das ist keine Würfelchronist-Datei (oder eine neuere Version).', keinBackup: 'Das ist ein einzelnes Abenteuer. Bitte im Bereich Abenteuer importieren.',
    dateiname: 'Würfelchronist Backup {datum}',
  },
  en: {
    titel: 'Backup', erklaerung: 'All your campaigns, adventures, heroes, logbooks and own stat blocks as one file. Audio recordings stay on this device.',
    herunterladen: 'Download backup', einspielen: 'Restore backup (.wuerfelchronist.json)', ueberschreiben: 'Overwrite existing entries with the state from the backup',
    pruefen: '“{titel}” from {datum}: {n} entries.', los: 'Restore', abbrechen: 'Cancel', fertig: 'Restored: {n} entries, {u} already existed and were skipped.',
    fehlerJson: 'The file is not valid JSON.', fehlerFormat: 'This is not a Würfelchronist file (or a newer version).', keinBackup: 'This is a single adventure. Please import it in the Adventure area.',
    dateiname: 'Würfelchronist backup {datum}',
  },
};

function Datensicherung() {
  const l = useT(B);
  const { locale } = useApp();
  const [datei, setDatei] = useState<Austausch | null>(null);
  const [ueber, setUeber] = useState(false);
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);
  const heute = new Date().toISOString().slice(0, 10);
  const lesen = async (f: File | undefined) => {
    setMeldung(null);
    setDatei(null);
    if (!f) return;
    try {
      const a = await dateiLesen(f);
      if (a.art !== 'backup') return setMeldung({ ok: false, text: l.keinBackup });
      setDatei(a);
    } catch (e) {
      setMeldung({ ok: false, text: (e as Error).message === 'json' ? l.fehlerJson : l.fehlerFormat });
    }
  };
  const einspielen = async () => {
    if (!datei) return;
    const r = await backupEinspielen(datei, ueber);
    setMeldung({ ok: true, text: fmt(l.fertig, { n: r.angelegt, u: r.uebersprungen }) });
    setDatei(null);
  };
  return (
    <section className="panel" aria-labelledby="backup-h" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2 id="backup-h" style={{ margin: 0 }}>{l.titel}</h2>
      <p className="muted" style={{ margin: 0 }}>{l.erklaerung}</p>
      <div className="row">
        <button type="button" className="primary" onClick={() => void backupExportieren(fmt(l.dateiname, { datum: heute }))}>{l.herunterladen}</button>
        <label className="field">
          {l.einspielen}
          <input type="file" accept=".json,application/json" onChange={(e) => { void lesen(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </div>
      {datei && (
        <div className="row">
          <span>{fmt(l.pruefen, { titel: datei.titel, datum: new Date(datei.exportiertAm).toLocaleString(locale === 'de' ? 'de-DE' : 'en-GB'), n: datei.docs.length })}</span>
          <label className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
            <input type="checkbox" checked={ueber} onChange={(e) => setUeber(e.target.checked)} style={{ minHeight: 0 }} />
            {l.ueberschreiben}
          </label>
          <button type="button" className="primary" onClick={() => void einspielen()}>{l.los}</button>
          <button type="button" onClick={() => setDatei(null)}>{l.abbrechen}</button>
        </div>
      )}
      {meldung && <p className={meldung.ok ? 'ok' : 'error'} role="status" style={{ margin: 0 }}>{meldung.text}</p>}
    </section>
  );
}

export function SettingsView() {
  const { t, themeId, setThemeId, locale, setLocale, logout, loggingOut, user } = useApp();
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
      <Datensicherung />
      <Verwaltung />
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
        <button type="button" onClick={logout} disabled={loggingOut}>
          {t('einst.abmelden')}
        </button>
      </section>
    </>
  );
}
