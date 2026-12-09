import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useLive } from '../lib/docs';
import { store, type Conflict } from '../lib/store';
import { docName, resolveConflict, type KonfliktWahl } from '../lib/sync';
import { fmt, useT } from './ui';

/**
 * Abgleich-Konflikte: dasselbe Dokument wurde auf zwei Geräten geändert.
 * Nichts wird still überschrieben; der SL sieht die Unterschiede und entscheidet.
 */

const L = {
  de: {
    knopf: '{n} Konflikt(e) lösen', titel: 'Abgleich-Konflikte', schliessen: 'Schließen', keine: 'Keine Konflikte. Alles ist abgeglichen.',
    erklaerung: 'Diese Einträge wurden auf einem anderen Gerät geändert, während du hier auch etwas geändert hast. Wähle pro Eintrag, welche Fassung gilt.',
    fremd: 'Dieser Eintrag gehört einem anderen Spielleiter-Konto (vermutlich wurde auf diesem Gerät das Konto gewechselt).',
    feld: 'Feld', meine: 'Meine Fassung (dieses Gerät)', server: 'Fassung vom Server', geloescht: 'gelöscht', leer: '(leer)',
    lokal: 'Meine behalten', serverNehmen: 'Server übernehmen', kopie: 'Beide behalten', alsKopie: 'Als eigene Kopie behalten', verwerfen: 'Meine verwerfen',
    kopieZusatz: ' (Kopie)', ohneName: 'ohne Titel', gleich: 'Keine inhaltlichen Unterschiede.',
    szene: 'Szene', nsc: 'NSC', quest: 'Quest', abenteuer: 'Abenteuer', kampagne: 'Kampagne', begegnung: 'Begegnung', sitzung: 'Spielabend', held: 'Held',
  },
  en: {
    knopf: 'Resolve {n} conflict(s)', titel: 'Sync conflicts', schliessen: 'Close', keine: 'No conflicts. Everything is in sync.',
    erklaerung: 'These entries were changed on another device while you also changed them here. Choose which version applies for each entry.',
    fremd: 'This entry belongs to another GM account (probably the account was switched on this device).',
    feld: 'Field', meine: 'My version (this device)', server: 'Server version', geloescht: 'deleted', leer: '(empty)',
    lokal: 'Keep mine', serverNehmen: 'Take server', kopie: 'Keep both', alsKopie: 'Keep as my own copy', verwerfen: 'Discard mine',
    kopieZusatz: ' (copy)', ohneName: 'untitled', gleich: 'No differences in content.',
    szene: 'Scene', nsc: 'NPC', quest: 'Quest', abenteuer: 'Adventure', kampagne: 'Campaign', begegnung: 'Encounter', sitzung: 'Session', held: 'Hero',
  },
};
type Lx = (typeof L)['de'];

const kurz = (v: unknown, leer: string): string => {
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) return leer;
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > 240 ? `${s.slice(0, 240)} …` : s;
};

export function KonflikteKnopf() {
  const l = useT(L);
  const anzahl = useLive(() => store.conflicts.count(), [], 0);
  const [offen, setOffen] = useState(false);
  if (anzahl === 0 && !offen) return null;
  return (
    <>
      {anzahl > 0 && <button type="button" className="konflikt-knopf" onClick={() => setOffen(true)}>{fmt(l.knopf, { n: anzahl })}</button>}
      {/* Außerhalb der Navigation rendern, damit Farben und Schrift der Seite gelten. */}
      {offen && createPortal(<KonflikteDialog l={l} onClose={() => setOffen(false)} />, document.body)}
    </>
  );
}

function KonflikteDialog({ l, onClose }: { l: Lx; onClose(): void }) {
  const liste = useLive(() => store.conflicts.toArray(), [], [] as Conflict[]);
  return (
    <div className="lesemodus konflikte" role="dialog" aria-modal="true" aria-label={l.titel}>
      <div className="row">
        <h2 className="grow" style={{ margin: 0 }}>{l.titel}</h2>
        <button type="button" onClick={onClose}>{l.schliessen}</button>
      </div>
      {liste.length === 0 ? <p>{l.keine}</p> : <p className="muted" style={{ margin: 0 }}>{l.erklaerung}</p>}
      {liste.map((c) => <KonfliktKarte key={c.id} c={c} l={l} />)}
    </div>
  );
}

function KonfliktKarte({ c, l }: { c: Conflict; l: Lx }) {
  const art = (l as Record<string, string>)[c.local.type] ?? c.local.type;
  const name = docName(c.local) || docName(c.server) || l.ohneName;
  const lokal = c.local.data;
  const server = c.server?.data ?? {};
  const felder = [...new Set([...Object.keys(lokal), ...Object.keys(server)])].filter((k) => JSON.stringify(lokal[k]) !== JSON.stringify(server[k]));
  const waehle = (w: KonfliktWahl) => void resolveConflict(store, c.id, w, l.kopieZusatz);
  return (
    <section className="panel konflikt" aria-label={`${art}: ${name}`}>
      <h3 style={{ margin: 0 }}>{art}: {name}</h3>
      {c.reason === 'fremd' ? (
        <p className="warn-text" style={{ margin: 0 }}>{l.fremd}</p>
      ) : felder.length === 0 && c.local.deleted === c.server?.deleted ? (
        <p className="muted" style={{ margin: 0 }}>{l.gleich}</p>
      ) : (
        <table className="konflikt-tabelle">
          <thead><tr><th>{l.feld}</th><th>{l.meine}</th><th>{l.server}</th></tr></thead>
          <tbody>
            {c.local.deleted !== (c.server?.deleted ?? false) && (
              <tr><th>–</th><td>{c.local.deleted ? l.geloescht : '✓'}</td><td>{c.server?.deleted ? l.geloescht : '✓'}</td></tr>
            )}
            {felder.map((k) => (
              <tr key={k}><th>{k}</th><td>{kurz(lokal[k], l.leer)}</td><td>{kurz(server[k], l.leer)}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="row">
        {c.reason === 'fremd' ? (
          <>
            <button type="button" className="primary" onClick={() => waehle('kopie')}>{l.alsKopie}</button>
            <button type="button" onClick={() => waehle('verwerfen')}>{l.verwerfen}</button>
          </>
        ) : (
          <>
            <button type="button" className="primary" onClick={() => waehle('lokal')}>{l.lokal}</button>
            <button type="button" onClick={() => waehle('server')}>{l.serverNehmen}</button>
            <button type="button" onClick={() => waehle('kopie')}>{l.kopie}</button>
          </>
        )}
      </div>
    </section>
  );
}
