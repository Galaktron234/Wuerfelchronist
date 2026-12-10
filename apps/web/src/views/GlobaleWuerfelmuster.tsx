import { useEffect, useState } from 'react';
import { GLOBAL_JE_SEITE, MERKMAL_KANTE, GLOBAL_VERWALTUNG_SEITE, type GlobalMuster } from '@wuerfelchronist/shared';
import { api } from '../lib/api';
import { useApp } from '../lib/app-context';
import { store } from '../lib/store';
import { ladeGlobaleMuster, useGlobaleMuster } from '../lib/wuerfel/global';
import { globalenWertVorschlagen, teileKameraMuster, type KameraWurf, type KameraWuerfel } from '../lib/wuerfel/laufzeit';
import { globalesMerkmal } from '../lib/wuerfel/lesen';
import { artLabel, gueltigerWert } from '../lib/wuerfel/werte';
import { ConfirmButton } from './ui';

function fehlerText(error: unknown, de: boolean) {
  const code = error instanceof Error ? error.message : String(error);
  const messages: Record<string, [string, string]> = {
    'seite-voll': ['Für diese Seite sind bereits alle Musterplätze belegt. Entferne zuerst ein veraltetes Muster.', 'All template slots for this face are full. Remove an outdated template first.'],
    'widerspruch': ['Dieses Merkmal wurde bereits mit einem anderen Wert eingereicht.', 'This descriptor was submitted with a different value.'],
    'tageslimit': ['Dein Tageslimit für Beiträge ist erreicht.', 'Your daily submission limit has been reached.'],
    'warteschlange-voll': ['Die Prüfwarteschlange ist voll.', 'The review queue is full.'],
    'Failed to fetch': ['Server nicht erreichbar. Erneut versuchen, solange der Wurf offen ist.', 'Server unavailable. Retry while the roll is still open.'],
    'konto-gewechselt': ['Konto gewechselt. Aktion abgebrochen.', 'Account changed. Action cancelled.'],
  };
  return messages[code]?.[de ? 0 : 1] ?? code;
}

export function GlobaleMusterStatus() {
  const { user, locale } = useApp();
  const de = locale === 'de', global = useGlobaleMuster();
  const konto = user?.id;
  const laden = () => konto && void ladeGlobaleMuster(konto, store?.accountId === konto ? store.syncSignal : undefined);
  useEffect(() => {
    if (!konto) return;
    const refresh = () => void ladeGlobaleMuster(konto, store?.accountId === konto ? store.syncSignal : undefined);
    refresh(); window.addEventListener('online', refresh);
    return () => window.removeEventListener('online', refresh);
  }, [konto]);
  const anzahl = global.stand?.muster.length ?? 0;
  return <section className="panel" aria-label={de ? 'Globale Würfelbibliothek' : 'Shared dice library'}>
    <div className="row"><h2 className="grow">{de ? 'Globale Würfelbibliothek' : 'Shared dice library'}</h2>
      <button type="button" disabled={!konto || global.laedt} onClick={laden}>{de ? 'Muster aktualisieren' : 'Refresh templates'}</button></div>
    <p className="muted">{de ? 'Freigegebene Merkmale ergänzen deine lokalen Vorlagen. Sie schlagen nur Werte vor, keine Spieler oder Würfelarten.' : 'Reviewed descriptors supplement your local templates. They suggest values, never players or die types.'}</p>
    <p role="status">{global.laedt ? (de ? 'Muster werden geladen …' : 'Loading templates …') : `${anzahl} ${de ? 'freigegebene Muster' : 'approved templates'}`}
      {global.status === 'fehler' || global.status === 'cache' ? ` · ${global.stand ? (de ? 'zuletzt gespeicherter Stand' : 'last cached snapshot') : (de ? 'nicht verfügbar; lokale Erkennung bleibt aktiv' : 'unavailable; local recognition remains active')}` : ''}</p>
    {global.status === 'nur-online' && <p className="warn-text" role="alert">{de ? 'Aktuelle Muster sind geladen, konnten aber nicht für den Offlinebetrieb gespeichert werden.' : 'Current templates are loaded but could not be saved for offline use.'}</p>}
    {global.stand && anzahl > 0 && <p className="muted kamera-klein">{de ? 'Stand' : 'Revision'}: {global.stand.revision.slice(0, 12)}</p>}
    {!anzahl && <p className="muted">{de ? 'Noch keine gemeinsamen Vorlagen auf diesem Gerät. Lege einen einzelnen Würfel in die Schale und reiche einen geprüften Wert zur Freigabe ein.' : 'No shared templates on this device yet. Place one die in the tray and submit a verified value for review.'}</p>}
  </section>;
}

/** A coarse view of the exact shared descriptor, not a crop or a stored photo. */
function MerkmalVorschau({ merkmal }: { merkmal: number[] }) {
  return <svg viewBox={`0 0 ${MERKMAL_KANTE} ${MERKMAL_KANTE}`} width="64" height="64" aria-hidden="true" shapeRendering="crispEdges">
    {merkmal.map((n, i) => {
      const grau = Math.max(0, Math.min(255, 128 + n * 4));
      return <rect key={i} x={i % MERKMAL_KANTE} y={Math.floor(i / MERKMAL_KANTE)} width="1" height="1" fill={`rgb(${grau},${grau},${grau})`} />;
    })}
  </svg>;
}

export function MusterAktionen({ wurf, w }: { wurf: KameraWurf; w: KameraWuerfel }) {
  const { user, locale, online } = useApp(), de = locale === 'de';
  const global = useGlobaleMuster();
  const [vorschau, setVorschau] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(false), [meldung, setMeldung] = useState(''), [error, setError] = useState(false);
  const [geteilt, setGeteilt] = useState(false);
  const einzel = !wurf.unsicher && wurf.wuerfel.length === 1 && !w.gefunden.liegtNoch;
  const gueltig = w.wert !== null && gueltigerWert(w.art, w.wert);
  const gemeinsameWerte = new Set(global.stand?.muster.filter((m) => m.art === w.art).map((m) => m.wert));
  if (!user?.id || w.erledigt || w.auslassen) return null;
  const vorbereiten = () => {
    setMeldung(''); setError(false);
    const m = globalesMerkmal(wurf.original, w.gefunden, w.art);
    if (!m) { setMeldung(de ? 'Kein ausreichend klares isoliertes Merkmal. Bitte erneut aufnehmen.' : 'No sufficiently clear isolated descriptor. Capture again.'); setError(true); }
    else setVorschau(m);
  };
  const teilen = async () => {
    if (w.wert === null || !vorschau) return;
    setBusy(true); setMeldung(''); setError(false);
    try {
      const r = await teileKameraMuster(wurf.id, w.id, w.art, w.wert, locale);
      setVorschau(null); setGeteilt(true);
      setMeldung(r.status === 'freigegeben' ? (de ? 'Dieses Muster ist bereits freigegeben.' : 'This template is already approved.') : (de ? 'Muster wartet auf Freigabe.' : 'Template awaiting review.'));
    } catch (e) { setError(true); setMeldung(fehlerText(e, de)); }
    finally { setBusy(false); }
  };
  return <div className="kamera-muster-aktionen">
    {w.quelle === 'global' && <p className="muted kamera-klein">{de ? 'Vorschlag aus globaler Bibliothek – Wert prüfen.' : 'Shared library suggestion – verify the value.'}</p>}
    {w.wert === null && gemeinsameWerte.size >= 2 && <button type="button" onClick={() => {
      const ok = globalenWertVorschlagen(wurf.id, w.id);
      setError(!ok); setMeldung(ok ? '' : (de ? 'Kein eindeutiger gemeinsamer Vorschlag.' : 'No unambiguous shared suggestion.'));
    }}>{de ? `Globalen ${artLabel(w.art, locale)}-Wert vorschlagen` : `Suggest shared ${artLabel(w.art, locale)} value`}</button>}
    {einzel && gueltig && !geteilt && (vorschau ? <div className="kamera-muster-vorschau">
      <MerkmalVorschau merkmal={vorschau} />
      <p className="kamera-klein">{de ? `Geprüft: ${artLabel(w.art, locale)} · ${w.wert}. Nur dieses abstrahierte Merkmal mit Art und Wert wird zur gemeinsamen Prüfung übertragen. Kein Kamerafoto, kein Spielername.` : `Verified: ${artLabel(w.art, locale)} · ${w.wert}. Only this abstract descriptor with type and value is submitted for shared review. No photo or player name.`}</p>
      <div className="row"><button type="button" disabled={busy || online === false} onClick={() => void teilen()}>{de ? 'Merkmal freigeben lassen' : 'Submit for review'}</button><button type="button" disabled={busy} onClick={() => setVorschau(null)}>{de ? 'Abbrechen' : 'Cancel'}</button></div>
      {online === false && <small className="muted">{de ? 'Zum Teilen muss der Server erreichbar sein.' : 'Sharing requires the server to be reachable.'}</small>}
    </div> : <button type="button" disabled={online === false} onClick={vorbereiten}>{de ? 'Geprüftes Muster beitragen' : 'Contribute verified template'}</button>)}
    {meldung && <p className={error ? 'warn-text kamera-klein' : 'muted kamera-klein'} role={error ? 'alert' : 'status'}>{meldung}</p>}
  </div>;
}

type Review = { total: number; eintraege: { id: string; muster: GlobalMuster }[] };
export function GlobaleMusterVerwaltung() {
  const { user, locale, online } = useApp(), de = locale === 'de';
  const [data, setData] = useState<Review | null>(null), [status, setStatus] = useState<'wartend' | 'freigegeben'>('wartend');
  const [offset, setOffset] = useState(0), [busy, setBusy] = useState(false), [fehler, setFehler] = useState('');
  const konto = user?.id;
  if (!user?.isAdmin || !konto) return null;
  const laden = async (filter = status, start = offset) => {
    setBusy(true); setFehler('');
    try {
      const result = await api<Review>(`/api/wuerfelmuster/verwaltung?status=${filter}&offset=${start}`, { accountId: konto });
      if (start > 0 && !result.eintraege.length) {
        const last = Math.max(0, Math.floor((result.total - 1) / GLOBAL_VERWALTUNG_SEITE) * GLOBAL_VERWALTUNG_SEITE);
        setData(await api<Review>(`/api/wuerfelmuster/verwaltung?status=${filter}&offset=${last}`, { accountId: konto })); setOffset(last);
      } else { setData(result); setOffset(start); }
      setStatus(filter);
    } catch (e) { setFehler(fehlerText(e, de)); }
    finally { setBusy(false); }
  };
  const entscheiden = async (id: string, aktion: 'freigeben' | 'entfernen') => {
    setBusy(true); setFehler('');
    try {
      await api(`/api/wuerfelmuster/verwaltung/${id}`, { method: 'PUT', body: { aktion }, accountId: konto });
      await ladeGlobaleMuster(konto, store?.accountId === konto ? store.syncSignal : undefined);
      await laden();
    } catch (e) { setFehler(fehlerText(e, de)); }
    finally { setBusy(false); }
  };
  return <section className="panel" aria-label={de ? 'Globale Würfelmuster verwalten' : 'Manage shared dice templates'}>
    <h2>{de ? 'Globale Würfelmuster verwalten' : 'Manage shared dice templates'}</h2>
    <p className="muted">{de ? `Nur geprüfte, eindeutig beschriftete Merkmale freigeben. Maximal ${GLOBAL_JE_SEITE} pro Würfelart und Wert. Im Zweifel entfernen; freigegebene Merkmale lassen sich widerrufen.` : `Approve only verified, clearly labelled descriptors. Maximum ${GLOBAL_JE_SEITE} per die type and value. Remove doubtful samples; approved descriptors can be revoked.`}</p>
    <div className="row"><button type="button" aria-pressed={data !== null && status === 'wartend'} disabled={busy || online === false} onClick={() => void laden('wartend', 0)}>{de ? 'Zur Prüfung' : 'Pending review'}</button>
      <button type="button" aria-pressed={data !== null && status === 'freigegeben'} disabled={busy || online === false} onClick={() => void laden('freigegeben', 0)}>{de ? 'Freigegeben' : 'Approved'}</button></div>
    {data && <><p className="muted">{data.total} {de ? 'Muster' : 'templates'}</p><ul className="kamera-muster-liste">{data.eintraege.map(({ id, muster }) => <li className="row" key={id}>
      <MerkmalVorschau merkmal={muster.merkmal} /><strong className="grow">{artLabel(muster.art, locale)} · {muster.wert}</strong>
      <fieldset disabled={busy || online === false} className="row kamera-muster-buttons">
        {status === 'wartend' && <button type="button" onClick={() => void entscheiden(id, 'freigeben')}>{de ? 'Freigeben' : 'Approve'}</button>}
        <ConfirmButton label={status === 'wartend' ? (de ? 'Ablehnen' : 'Reject') : (de ? 'Widerrufen' : 'Revoke')} confirm={de ? 'Dieses Merkmal entfernen?' : 'Remove this descriptor?'} onConfirm={() => void entscheiden(id, 'entfernen')} />
      </fieldset></li>)}</ul>
      {data.total > GLOBAL_VERWALTUNG_SEITE && <div className="row"><button type="button" disabled={busy || offset === 0} onClick={() => void laden(status, Math.max(0, offset - GLOBAL_VERWALTUNG_SEITE))}>{de ? 'Zurück' : 'Previous'}</button><span>{offset + 1}–{Math.min(data.total, offset + GLOBAL_VERWALTUNG_SEITE)}</span><button type="button" disabled={busy || offset + GLOBAL_VERWALTUNG_SEITE >= data.total} onClick={() => void laden(status, offset + GLOBAL_VERWALTUNG_SEITE)}>{de ? 'Weiter' : 'Next'}</button></div>}</>}
    {fehler && <p role="alert" className="warn-text">{fehler}</p>}
  </section>;
}
