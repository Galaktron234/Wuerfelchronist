import { dsa5, type LibraryEntry, type SystemId } from '@wuerfelchronist/shared';
import { useState } from 'react';
import { useApp } from '../lib/app-context';
import { LibraryPicker } from './ui';

type Auswahl = (entry: LibraryEntry, werte?: dsa5.Dsa5Kreatur) => void;

export function VorlagenHinweis({ k }: { k: dsa5.Dsa5Kreatur }) {
  const de = useApp().locale === 'de';
  if (!k.vorlage) {
    const fehlt = dsa5.fehlendeWerte(k);
    return fehlt.length ? <p className="warn-text">{de ? 'Werte ergänzen' : 'Missing values'} · {fehlt.join(', ')}</p> : null;
  }
  const aenderungen = Object.entries(k.vorlage.werte).filter(([, n]) => n)
    .map(([key, n]) => `${key.toUpperCase()} ${n! > 0 ? '+' : ''}${n}`);
  return <div>
    <strong>{de ? 'Kreaturenvorlage' : 'Creature template'}</strong>
    <p>{de ? 'Wähle beim Hinzufügen einen Ursprungskörper (UK). Nur die mit UK gekennzeichneten Werte werden übernommen.' : 'Choose a base creature (UK) when adding this template. Only values marked UK are inherited.'}</p>
    {aenderungen.length > 0 && <p>{aenderungen.join(' · ')}</p>}
  </div>;
}

export function GegnerAuswahl({ system, label, onPick }: { system: SystemId; label: string; onPick: Auswahl }) {
  const [offen, setOffen] = useState<LibraryEntry | null>(null);
  if (offen) return <GegnerWerte entry={offen} onCancel={() => setOffen(null)}
    onPick={(e, werte) => { onPick(e, werte); setOffen(null); }} />;
  return <LibraryPicker system={system} kinds={['kreatur', 'nsc']} label={label} onPick={e => {
    if (system === 'dsa5' && dsa5.fehlendeWerte(e.data as dsa5.Dsa5Kreatur).length) setOffen(e);
    else onPick(e);
  }} />;
}

export function GegnerWerte({ entry, onPick, onCancel, bearbeiten }: {
  entry: LibraryEntry; onPick: Auswahl; onCancel(): void; bearbeiten?: boolean;
}) {
  const de = useApp().locale === 'de';
  const quelle = entry.data as dsa5.Dsa5Kreatur;
  const [basis, setBasis] = useState<LibraryEntry | null>(null);
  const [fehler, setFehler] = useState('');
  const [k, setK] = useState(quelle);
  const [name, setName] = useState(entry.name);
  const abbruch = <button type="button" className="quiet-action" onClick={onCancel}>{de ? 'Abbrechen' : 'Cancel'}</button>;
  const wahl = (e: LibraryEntry) => {
    const ursprung = e.data as dsa5.Dsa5Kreatur;
    if (ursprung.vorlage) {
      setFehler(de ? 'Wähle einen NSC oder eine Kreatur mit eigenen Werten.' : 'Choose an NPC or creature with its own stats.');
      return;
    }
    setBasis(e);
    setFehler('');
    setK(dsa5.mitUrsprung(quelle, ursprung));
    setName(`${entry.name} (${e.name})`);
  };
  if (quelle.vorlage && !basis) return <section className="gegner-werte">
    <h3>{entry.name}</h3>
    <VorlagenHinweis k={quelle} />
    <LibraryPicker system="dsa5" kinds={['kreatur', 'nsc']} label={de ? 'Ursprungskörper' : 'Base creature'} onPick={wahl} autoFocus />
    {fehler && <p role="alert" className="error">{fehler}</p>}
    {abbruch}
  </section>;
  const fehlt = dsa5.fehlendeKampfwerte(k);
  const optional = dsa5.fehlendeWerte(k).filter(key => !fehlt.includes(key));
  return <form className="gegner-werte" onSubmit={event => {
    event.preventDefault();
    if (fehlt.length || !name.trim()) return;
    const result = dsa5.Dsa5Kreatur.safeParse(k);
    if (!result.success) { setFehler(de ? 'Prüfe die Zahlenwerte.' : 'Check numeric values.'); return; }
    const werte = result.data;
    delete werte.notizen; // Der Quelltext bleibt beim Bibliothekseintrag.
    onPick({ ...entry, name: name.trim() }, werte);
  }}>
    {basis && <div className="row"><strong className="grow">{de ? 'Ursprungskörper' : 'Base creature'} · {basis.name}</strong>
      <button type="button" onClick={() => setBasis(null)}>{de ? 'Wechseln' : 'Change'}</button></div>}
    <label className="field">{de ? 'Name des Gegners' : 'Enemy name'}<input required value={name} onChange={e => setName(e.target.value)} /></label>
    <div className="gegner-felder">
      {dsa5.DSA5_EIGENSCHAFTEN.map(key => <label className="field" key={key}>{key}
        <input type="number" value={k.eigenschaften[key] ?? ''} onChange={e => setK({ ...k, eigenschaften: {
          ...k.eigenschaften, [key]: e.target.value === '' ? null : Number(e.target.value),
        } })} />
      </label>)}
      {dsa5.grundwerte.map(key => <label className="field" key={key}>{dsa5.werteNamen[key]}
        <input type={key === 'ini' ? 'text' : 'number'} required={key === 'lep' || key === 'ini'} min={key === 'lep' ? 1 : undefined}
          value={k[key] ?? ''} onChange={e => setK({ ...k, [key]: key === 'ini' ? e.target.value : e.target.value === '' ? null : Number(e.target.value) })} />
      </label>)}
    </div>
    {k.angriffe.length > 0 && <details><summary>{de ? 'Angriffe' : 'Attacks'}</summary>
      {k.angriffe.map((a, i) => <p key={i}>{[a.name, a.at != null && 'AT ' + a.at, a.fk != null && 'FK ' + a.fk, a.tp].filter(Boolean).join(' · ')}</p>)}
    </details>}
    {quelle.notizen && <details><summary>{de ? 'Quellenwerte' : 'Source values'}</summary><p style={{whiteSpace: 'pre-wrap'}}>{quelle.notizen}</p></details>}
    {optional.length > 0 && <p className="muted">{de ? 'Noch offen' : 'Missing values'} · {optional.join(', ')}</p>}
    {fehlt.length > 0 && <p role="status" className="warn-text">{de ? 'Für den Kampf erforderlich' : 'Required for combat'} · {fehlt.join(', ')}{fehlt.includes('INI') && (de ? ' (12 oder 12+1W6)' : ' (12 or 12+1W6)')}</p>}
    {fehler && <p role="alert" className="error">{fehler}</p>}
    <div className="row"><button className="primary" type="submit" disabled={!!fehlt.length || !name.trim()}>
      {bearbeiten ? de ? 'Werte übernehmen' : 'Apply stats' : de ? 'Gegner hinzufügen' : 'Add enemy'}
    </button>{abbruch}</div>
  </form>;
}
