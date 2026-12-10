import { useState } from 'react';
import type { Austausch } from '@wuerfelchronist/shared';
import { useApp } from '../lib/app-context';
import { backupEinspielen, backupExportieren, dateiLesen } from '../lib/austausch';
import { THEMES, themeFor } from '../lib/themes';
import { fmt, useT } from './ui';
import { Verwaltung } from './Verwaltung';
import { GlobaleMusterVerwaltung } from './GlobaleWuerfelmuster';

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
  const { t, themeId, setThemeId, locale, setLocale, logout, loggingOut, user, abenteuerId,
    allowAdventureTheme = false, setAllowAdventureTheme, effectiveThemeId = themeId,
    appearanceStatus = 'synced', appearanceStorageError = false } = useApp();
  const current = themeFor(effectiveThemeId);
  const de = locale === 'de';
  return (
    <>
      <header className="page-header"><div className="page-heading-copy"><p className="eyebrow">{de ? 'Persönlicher Arbeitsbereich' : 'Personal workspace'}</p><h1>{t('einst.titel')}</h1><p className="muted">{de ? 'Darstellung, Konto und Sicherungen.' : 'Appearance, account and backups.'}</p></div></header>
      <section className="panel" aria-labelledby="theme-h">
        <h2 id="theme-h">{t('einst.theme')}</h2>
        <p className="muted">{de ? 'Deine persönliche Darstellung gilt auf allen Geräten, auf denen du mit diesem Konto angemeldet bist.' : 'Your personal appearance follows this account across your devices.'}</p>
        <div role="radiogroup" aria-labelledby="theme-h" className="theme-options">
          {THEMES.map((th) => (
            <label key={th.id} className="theme-option" data-selected={th.id === themeId}>
              <input type="radio" name="personal-theme" value={th.id} checked={th.id === themeId} onChange={() => setThemeId(th.id)} />
              <span className="theme-swatches" style={{ background: th.bg }} aria-hidden="true">
                {[th.panel, th.accent, th.ink].map((c) => (
                  <span key={c} style={{ background: c, borderColor: th.line }} />
                ))}
              </span>
              <span className="theme-option-text"><strong>{th.name}</strong><span className="muted">{th.description}</span></span>
            </label>
          ))}
        </div>
        <div className="appearance-scope">
          <label className="row"><input type="checkbox" checked={allowAdventureTheme} onChange={(event) => setAllowAdventureTheme?.(event.target.checked)} />
            {de ? 'Darstellung des Abenteuers verwenden' : 'Use the adventure’s appearance'}</label>
          <p className="muted">{de ? 'Wenn eingeschaltet, bestimmt das geöffnete Abenteuer die Darstellung. Ohne geöffnetes Abenteuer gilt deine persönliche Auswahl.' : 'When enabled, the open adventure controls appearance. Without an open adventure, your personal choice applies.'}</p>
          <p>{de ? 'Aktuell angezeigt: ' : 'Currently displayed: '}<strong>{current.name}</strong>{allowAdventureTheme && abenteuerId
            ? (de ? ' · Vorgabe des geöffneten Abenteuers' : ' · Open adventure’s choice')
            : (de ? ' · Deine persönliche Auswahl' : ' · Your personal choice')}</p>
        </div>
        <p className="muted appearance-status" role="status">{de ? {
          loading: 'Kontoeinstellung wird geladen.', synced: 'Darstellung mit deinem Konto abgeglichen.', pending: 'Auswahl auf diesem Gerät übernommen. Der Kontoabgleich steht noch aus.', error: 'Der Kontoabgleich ist momentan nicht möglich. Deine lokale Auswahl bleibt erhalten und wird erneut abgeglichen.',
        }[appearanceStatus] : {
          loading: 'Loading account preference.', synced: 'Appearance synced with your account.', pending: 'Choice applied on this device. Account sync is pending.', error: 'Account sync is unavailable. Your local choice is retained and will be synced again.',
        }[appearanceStatus]}</p>
        {appearanceStorageError && <p className="warn" role="alert">{de ? 'Der Browser konnte die Auswahl nicht dauerhaft speichern. Sie gilt für den geöffneten Tab; offline kann sie beim Neuladen verloren gehen.' : 'The browser could not save this choice permanently. It applies to this tab, but may be lost on an offline reload.'}</p>}
      </section>
      <Datensicherung />
      <Verwaltung />
      {user.isAdmin && <GlobaleMusterVerwaltung key={user.id} />}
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
