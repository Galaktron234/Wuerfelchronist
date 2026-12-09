import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, type User } from '../lib/api';
import { useApp } from '../lib/app-context';
import { fmt, useT } from './ui';

/** Konto, Konten der anderen Spielleiter und Sicherungen auf dem Server (Einstellungen). */

const B = {
  de: {
    konto: 'Mein Konto', angemeldet: 'Angemeldet als {name} ({user}).', altesPw: 'Aktuelles Passwort', neuesPw: 'Neues Passwort (mind. 10 Zeichen)',
    pwWdh: 'Neues Passwort wiederholen', pwAendern: 'Passwort ändern', pwGeaendert: 'Passwort geändert. Andere Geräte sind abgemeldet.',
    pwUngleich: 'Die neuen Passwörter stimmen nicht überein.', pwKurz: 'Das Passwort braucht mindestens 10 Zeichen.', altFalsch: 'Das aktuelle Passwort stimmt nicht.',
    offline: 'Dafür braucht es eine Verbindung zum Server.', fehler: 'Das hat nicht geklappt ({code}).',
    konten: 'Spielleiter-Konten', kontenText: 'Jeder Spielleiter sieht nur seine eigenen Kampagnen. Bibliothek und Regeldaten teilen sich alle.',
    benutzer: 'Benutzername', anzeige: 'Anzeigename', passwort: 'Startpasswort (mind. 10 Zeichen)', anlegen: 'Konto anlegen', angelegt: 'Konto „{user}“ angelegt. Gib das Startpasswort persönlich weiter.',
    vergeben: 'Diesen Benutzernamen gibt es schon.', admin: 'Administrator', zuruecksetzen: 'Passwort zurücksetzen', neuesFuer: 'Neues Passwort für {user}',
    setzen: 'Setzen', abbrechen: 'Abbrechen', gesetzt: 'Neues Passwort für „{user}“ gesetzt; das Konto ist abgemeldet und entsperrt.',
    sicherungen: 'Sicherungen auf dem Server', sicherungenText: 'Der Server sichert jede Nacht die komplette Datenbank und hebt die Sicherungen der letzten 14 Tage auf. Kopiere ab und zu eine davon auf ein anderes Gerät.',
    jetzt: 'Jetzt sichern', keine: 'Noch keine Sicherung vorhanden.', laden: 'Herunterladen', datei: 'Datei', groesse: 'Größe', erstellt: 'Angelegt', neu: 'Sicherung {datei} angelegt.',
  },
  en: {
    konto: 'My account', angemeldet: 'Signed in as {name} ({user}).', altesPw: 'Current password', neuesPw: 'New password (min. 10 characters)',
    pwWdh: 'Repeat new password', pwAendern: 'Change password', pwGeaendert: 'Password changed. Other devices have been signed out.',
    pwUngleich: 'The new passwords do not match.', pwKurz: 'The password needs at least 10 characters.', altFalsch: 'The current password is wrong.',
    offline: 'This needs a connection to the server.', fehler: 'That did not work ({code}).',
    konten: 'Game master accounts', kontenText: 'Every game master only sees their own campaigns. Library and rules data are shared.',
    benutzer: 'Username', anzeige: 'Display name', passwort: 'Initial password (min. 10 characters)', anlegen: 'Create account', angelegt: 'Account “{user}” created. Hand over the initial password in person.',
    vergeben: 'This username already exists.', admin: 'Administrator', zuruecksetzen: 'Reset password', neuesFuer: 'New password for {user}',
    setzen: 'Set', abbrechen: 'Cancel', gesetzt: 'New password set for “{user}”; the account is signed out and unlocked.',
    sicherungen: 'Backups on the server', sicherungenText: 'The server backs up the complete database every night and keeps the backups of the last 14 days. Copy one of them to another device now and then.',
    jetzt: 'Back up now', keine: 'No backup yet.', laden: 'Download', datei: 'File', groesse: 'Size', erstellt: 'Created', neu: 'Backup {datei} created.',
  },
};

type Meldung = { ok: boolean; text: string } | null;
type L = (typeof B)['de'];

function fehlerText(l: L, e: unknown, besonders: Record<string, string> = {}): string {
  if (!(e instanceof ApiError)) return l.offline;
  return besonders[e.code] ?? fmt(l.fehler, { code: e.code });
}

function Hinweis({ m }: { m: Meldung }) {
  return m ? <p className={m.ok ? 'ok' : 'error'} role="status" style={{ margin: 0 }}>{m.text}</p> : null;
}

function MeinKonto({ user }: { user: User }) {
  const l = useT(B);
  const [alt, setAlt] = useState('');
  const [neu, setNeu] = useState('');
  const [wdh, setWdh] = useState('');
  const [m, setM] = useState<Meldung>(null);
  const senden = async (e: FormEvent) => {
    e.preventDefault();
    if (neu.length < 10) return setM({ ok: false, text: l.pwKurz });
    if (neu !== wdh) return setM({ ok: false, text: l.pwUngleich });
    try {
      await api('/api/auth/passwort', { method: 'POST', body: { alt, neu } });
      setAlt(''); setNeu(''); setWdh('');
      setM({ ok: true, text: l.pwGeaendert });
    } catch (err) {
      setM({ ok: false, text: fehlerText(l, err, { 'altes-passwort-falsch': l.altFalsch }) });
    }
  };
  return (
    <section className="panel" aria-labelledby="konto-h" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2 id="konto-h" style={{ margin: 0 }}>{l.konto}</h2>
      <p className="muted" style={{ margin: 0 }}>{fmt(l.angemeldet, { name: user.displayName, user: user.username })}</p>
      <form className="row" onSubmit={(e) => void senden(e)} style={{ alignItems: 'flex-end' }}>
        <label className="field">{l.altesPw}<input type="password" autoComplete="current-password" value={alt} onChange={(e) => setAlt(e.target.value)} required /></label>
        <label className="field">{l.neuesPw}<input type="password" autoComplete="new-password" value={neu} onChange={(e) => setNeu(e.target.value)} required /></label>
        <label className="field">{l.pwWdh}<input type="password" autoComplete="new-password" value={wdh} onChange={(e) => setWdh(e.target.value)} required /></label>
        <button type="submit">{l.pwAendern}</button>
      </form>
      <Hinweis m={m} />
    </section>
  );
}

function Konten() {
  const l = useT(B);
  const [konten, setKonten] = useState<User[] | null>(null);
  const [m, setM] = useState<Meldung>(null);
  const [form, setForm] = useState({ username: '', displayName: '', password: '' });
  const [reset, setReset] = useState<{ user: User; pw: string } | null>(null);
  const laden = useCallback(async () => {
    try {
      setKonten((await api<{ users: User[] }>('/api/users')).users);
    } catch (e) {
      setM({ ok: false, text: fehlerText(l, e) });
    }
  }, [l]);
  useEffect(() => void laden(), [laden]);
  const anlegen = async (e: FormEvent) => {
    e.preventDefault();
    if (form.password.length < 10) return setM({ ok: false, text: l.pwKurz });
    try {
      await api('/api/users', { method: 'POST', body: form });
      setM({ ok: true, text: fmt(l.angelegt, { user: form.username.trim() }) });
      setForm({ username: '', displayName: '', password: '' });
      await laden();
    } catch (err) {
      setM({ ok: false, text: fehlerText(l, err, { 'name-vergeben': l.vergeben }) });
    }
  };
  const setzen = async (e: FormEvent) => {
    e.preventDefault();
    if (!reset) return;
    if (reset.pw.length < 10) return setM({ ok: false, text: l.pwKurz });
    try {
      await api(`/api/users/${reset.user.id}/passwort`, { method: 'PUT', body: { passwort: reset.pw } });
      setM({ ok: true, text: fmt(l.gesetzt, { user: reset.user.username }) });
      setReset(null);
    } catch (err) {
      setM({ ok: false, text: fehlerText(l, err) });
    }
  };
  return (
    <section className="panel" aria-labelledby="konten-h" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2 id="konten-h" style={{ margin: 0 }}>{l.konten}</h2>
      <p className="muted" style={{ margin: 0 }}>{l.kontenText}</p>
      {konten && (
        <ul className="konten-liste">
          {konten.map((u) => (
            <li key={u.id}>
              <span><strong>{u.displayName}</strong> <span className="muted">{u.username}{u.isAdmin ? ` · ${l.admin}` : ''}</span></span>
              <button type="button" onClick={() => setReset({ user: u, pw: '' })}>{l.zuruecksetzen}</button>
            </li>
          ))}
        </ul>
      )}
      {reset && (
        <form className="row" onSubmit={(e) => void setzen(e)} style={{ alignItems: 'flex-end' }}>
          <label className="field">
            {fmt(l.neuesFuer, { user: reset.user.username })}
            <input type="password" autoComplete="new-password" value={reset.pw} onChange={(e) => setReset({ ...reset, pw: e.target.value })} required autoFocus />
          </label>
          <button type="submit" className="primary">{l.setzen}</button>
          <button type="button" onClick={() => setReset(null)}>{l.abbrechen}</button>
        </form>
      )}
      <form className="row" onSubmit={(e) => void anlegen(e)} style={{ alignItems: 'flex-end' }}>
        <label className="field">{l.benutzer}<input autoComplete="off" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required minLength={2} maxLength={40} /></label>
        <label className="field">{l.anzeige}<input autoComplete="off" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} required maxLength={80} /></label>
        <label className="field">{l.passwort}<input type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required /></label>
        <button type="submit" className="primary">{l.anlegen}</button>
      </form>
      <Hinweis m={m} />
    </section>
  );
}

interface Sicherung { datei: string; datum: string; groesse: number; erstellt: string }

function ServerSicherungen() {
  const l = useT(B);
  const { locale } = useApp();
  const [liste, setListe] = useState<Sicherung[] | null>(null);
  const [m, setM] = useState<Meldung>(null);
  const [laeuft, setLaeuft] = useState(false);
  const laden = useCallback(async () => {
    try {
      setListe((await api<{ sicherungen: Sicherung[] }>('/api/admin/sicherungen')).sicherungen);
    } catch (e) {
      setM({ ok: false, text: fehlerText(l, e) });
    }
  }, [l]);
  useEffect(() => void laden(), [laden]);
  const jetzt = async () => {
    setLaeuft(true);
    try {
      const r = await api<{ sicherung: Sicherung }>('/api/admin/sicherungen', { method: 'POST' });
      setM({ ok: true, text: fmt(l.neu, { datei: r.sicherung.datei }) });
      await laden();
    } catch (e) {
      setM({ ok: false, text: fehlerText(l, e) });
    } finally {
      setLaeuft(false);
    }
  };
  const datum = (iso: string) => new Date(iso).toLocaleString(locale === 'de' ? 'de-DE' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <section className="panel" aria-labelledby="sich-h" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2 id="sich-h" style={{ margin: 0 }}>{l.sicherungen}</h2>
      <p className="muted" style={{ margin: 0 }}>{l.sicherungenText}</p>
      <div className="row">
        <button type="button" onClick={() => void jetzt()} disabled={laeuft}>{l.jetzt}</button>
      </div>
      {liste && liste.length === 0 && <p className="muted" style={{ margin: 0 }}>{l.keine}</p>}
      {liste && liste.length > 0 && (
        <table className="kompakt">
          <thead><tr><th scope="col">{l.datei}</th><th scope="col">{l.erstellt}</th><th scope="col">{l.groesse}</th><th scope="col"><span className="sr-only">{l.laden}</span></th></tr></thead>
          <tbody>
            {liste.map((s) => (
              <tr key={s.datei}>
                <td>{s.datei}</td>
                <td>{datum(s.erstellt)}</td>
                <td>{(s.groesse / 1e6).toFixed(2)} MB</td>
                <td><a href={`/api/admin/sicherungen/${encodeURIComponent(s.datei)}`} download>{l.laden}</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Hinweis m={m} />
    </section>
  );
}

export function Verwaltung() {
  const { user } = useApp();
  return (
    <>
      <MeinKonto user={user} />
      {user.isAdmin && <Konten />}
      {user.isAdmin && <ServerSicherungen />}
    </>
  );
}
