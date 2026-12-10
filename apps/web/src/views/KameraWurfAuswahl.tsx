import { useLayoutEffect, useRef, useState } from 'react';
import { useApp } from '../lib/app-context';
import { useLive } from '../lib/docs';
import { store, type LocalStore } from '../lib/store';
import { gueltigerWert, wurfText, type WurfWert } from '../lib/wuerfel/werte';
import { leseBestaetigteWuerfe, verwerfeWurf, verwendeWurf, type BestaetigterWurf } from '../lib/wuerfel/wuerfe';
import { ConfirmButton } from './ui';

/** Bereits eingetragene DSA-Werte bleiben erhalten; neue Werte füllen freie Felder von links. */
export function dsaWerteEinsetzen(vorhanden: readonly string[], wuerfel: readonly WurfWert[]): string[] {
  if (vorhanden.length !== 3 || !wuerfel.length || wuerfel.some((w) => w.art !== 'w20' || !gueltigerWert(w.art, w.wert)))
    throw new Error('Für diese Probe werden ein bis drei W20 benötigt.');
  if (wuerfel.length > vorhanden.filter((v) => !v.trim()).length) throw new Error('Nicht genügend freie Wurffelder.');
  let next = 0;
  return vorhanden.map((v) => v.trim() || next === wuerfel.length ? v : String(wuerfel[next++]!.wert));
}

export function passendeWuerfel(wurf: BestaetigterWurf, art: WurfWert['art'], min: number, max = min): boolean {
  return wurf.wuerfel.length >= min && wurf.wuerfel.length <= max
    && wurf.wuerfel.every((w) => w.art === art && gueltigerWert(w.art, w.wert));
}

interface Props {
  sitzungId: string;
  verwendung: string;
  heldId?: string | null;
  heldName?: string;
  /** Fachliche Prüfung vor Verbrauch des Wurfs. null = passt. */
  pruefen(wurf: BestaetigterWurf): string | null;
  onUse?(wurf: BestaetigterWurf): void;
  /** Persistierende Zieländerungen gehören in dieselbe Transaktion wie der Wurfverbrauch. */
  onSave?(wurf: BestaetigterWurf): Promise<void>;
  onBusyChange?(busy: boolean): void;
  ersetztVorhandene?: boolean;
  hinweis?: string;
  db?: LocalStore;
}

/** Nur vom SL bestätigte Würfe kommen aus dieser Warteliste. Auswahl und Übernahme sind getrennt. */
export function KameraWurfAuswahl({ sitzungId, verwendung, heldId, heldName, pruefen, onUse, onSave, onBusyChange, ersetztVorhandene = false, hinweis, db: supplied }: Props) {
  const { locale, abenteuerId } = useApp();
  const de = locale === 'de';
  const [db] = useState(() => supplied ?? store);
  const wuerfe = useLive(() => leseBestaetigteWuerfe(db), [db.name], [] as BestaetigterWurf[]);
  const [offen, setOffen] = useState(false);
  const [alle, setAlle] = useState(false);
  const [wahl, setWahl] = useState('');
  const [freigabe, setFreigabe] = useState('');
  const [ersatz, setErsatz] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const mounted = useRef(false);
  const uebernahme = useRef<AbortController | null>(null);
  const [meldung, setMeldung] = useState('');
  const wartend = wuerfe.filter((w) => !w.verwendet && (!w.sitzungId || w.sitzungId === sitzungId) && (!w.abenteuerId || w.abenteuerId === abenteuerId));
  const sichtbar = wartend.filter((w) => !heldId || w.heldId === heldId || alle);
  const selected = sichtbar.find((w) => w.id === wahl);
  const fremd = !!selected && (!!heldId || !!heldName) && (!heldId || selected.heldId !== heldId);
  const auswahlKey = `${selected?.id ?? ''}:${heldId ?? heldName ?? ''}:${verwendung}`;
  const problem = selected ? pruefen(selected) : null;

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; uebernahme.current?.abort(); };
  }, []);
  useLayoutEffect(() => () => uebernahme.current?.abort(), [sitzungId, verwendung, heldId, heldName]);

  const bearbeitung = (value: boolean) => {
    busyRef.current = value;
    if (mounted.current) setBusy(value);
    onBusyChange?.(value);
  };

  const uebernehmen = async () => {
    if (!selected || busyRef.current || problem || (fremd && freigabe !== auswahlKey) || (ersetztVorhandene && ersatz !== auswahlKey)) return;
    const abbruch = new AbortController();
    uebernahme.current = abbruch;
    bearbeitung(true);
    setMeldung('');
    try {
      // Noch einmal aus der Datenbank lesen: ein anderer Tab könnte den Wurf bereits verwendet haben.
      const current = (await leseBestaetigteWuerfe(db)).find((w) => w.id === selected.id);
      if (abbruch.signal.aborted) throw new Error('Wurfübernahme abgebrochen.');
      if (!current || current.verwendet) throw new Error(de ? 'Dieser Wurf wurde bereits verwendet.' : 'This roll has already been used.');
      const reason = pruefen(current);
      if (reason) throw new Error(reason);
      const w = await verwendeWurf(db, current.id, sitzungId, verwendung, locale, onSave, abbruch.signal);
      if (!mounted.current || abbruch.signal.aborted) return;
      onUse?.(w);
      setWahl('');
      setFreigabe('');
      setErsatz('');
      setMeldung(de ? 'Kamerawerte übernommen. Du kannst sie weiterhin ändern.' : 'Camera values applied. You can still edit them.');
    } catch (error) {
      if (mounted.current) setMeldung(abbruch.signal.aborted
        ? de ? 'Übernahme abgebrochen: Das Ziel wurde geschlossen oder geändert. Der Wurf bleibt verfügbar.' : 'Import cancelled: the target was closed or changed. The roll remains available.'
        : error instanceof Error ? error.message : String(error));
    } finally { uebernahme.current = null; bearbeitung(false); }
  };

  const verwerfen = async () => {
    if (!selected || busyRef.current) return;
    bearbeitung(true);
    setMeldung('');
    try {
      await verwerfeWurf(db, selected.id);
      setWahl('');
      setFreigabe('');
      setErsatz('');
      setMeldung(de ? 'Wurf verworfen. Sein Eintrag im Spielprotokoll bleibt erhalten.' : 'Roll discarded. Its session log entry is kept.');
    } catch (error) {
      setMeldung(error instanceof Error ? error.message : String(error));
    } finally { bearbeitung(false); }
  };

  return (
    <div className="kamera-wurf-auswahl no-print" style={{ margin: '8px 0' }}>
      <button type="button" className="mini-text" aria-expanded={offen} onClick={() => setOffen(!offen)}>
        {de ? 'Kamerawurf' : 'Camera roll'} · {verwendung} ({sichtbar.length})
      </button>
      {offen && <div style={{ padding: '8px 0' }}>
        {hinweis && <p className="muted" style={{ margin: '0 0 6px' }}>{hinweis}</p>}
        {heldId && <label className="row" style={{ gap: 6 }}>
          <input type="checkbox" checked={alle} disabled={busy} onChange={(e) => { setAlle(e.target.checked); setWahl(''); setMeldung(''); }} />
          {de ? 'Auch Würfe anderer oder nicht zugeordneter Spieler zeigen' : 'Also show rolls from other or unassigned players'}
        </label>}
        {sichtbar.length === 0 ? <p className="muted" style={{ margin: '6px 0' }}>
          {de ? 'Keine passenden bestätigten Würfe. Bestätige den Wurf zuerst im Würfelprotokoll der Kamera.' : 'No matching confirmed rolls. Confirm a roll in the camera dice log first.'}
        </p> : <div className="row" style={{ gap: 8 }}>
          <label className="field" style={{ flex: '1 1 200px' }}>
            {de ? 'Bestätigter Wurf' : 'Confirmed roll'} · {verwendung}
            <select value={selected?.id ?? ''} disabled={busy} onChange={(e) => { setWahl(e.target.value); setMeldung(''); }}>
              <option value="">{de ? 'Wurf auswählen …' : 'Choose a roll …'}</option>
              {sichtbar.map((w) => <option key={w.id} value={w.id}>
                {w.spieler} · {wurfText(w.wuerfel, locale)} · {new Date(w.zeit).toLocaleTimeString(locale)}
              </option>)}
            </select>
          </label>
          <button type="button" disabled={!selected || busy || !!problem || (fremd && freigabe !== auswahlKey) || (ersetztVorhandene && ersatz !== auswahlKey)} onClick={() => void uebernehmen()}>
            {de ? 'Werte übernehmen' : 'Apply values'}
          </button>
          {selected && !busy && <ConfirmButton key={selected.id} label={de ? 'Wurf verwerfen' : 'Discard roll'} confirm={de ? 'Diesen Vorschlag verwerfen?' : 'Discard this suggestion?'} onConfirm={() => void verwerfen()} />}
        </div>}
        {fremd && <label className="row warn-text" style={{ gap: 6 }}>
          <input type="checkbox" checked={freigabe === auswahlKey} disabled={busy} onChange={(e) => setFreigabe(e.target.checked ? auswahlKey : '')} />
          {de ? `Wurf von ${selected!.spieler} bewusst für ${heldName || heldId} verwenden` : `Use ${selected!.spieler}'s roll for ${heldName || heldId}`}
        </label>}
        {selected && ersetztVorhandene && <label className="row" style={{ gap: 6 }}>
          <input type="checkbox" checked={ersatz === auswahlKey} disabled={busy} onChange={(e) => setErsatz(e.target.checked ? auswahlKey : '')} />
          {de ? 'Vorhandene Eingaben ersetzen' : 'Replace existing values'}
        </label>}
        {problem && <p className="warn-text" role="status" style={{ margin: '6px 0' }}>{problem}</p>}
      </div>}
      {meldung && <p role="status" className="muted" style={{ margin: '6px 0' }}>{meldung}</p>}
    </div>
  );
}
