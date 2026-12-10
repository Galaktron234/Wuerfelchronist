import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AUSTAUSCH_FORMAT, AUSTAUSCH_VERSION, SYNC_MAX_BYTES, austauschDateiname } from '@wuerfelchronist/shared';
import { useLive } from '../lib/docs';
import { store, type Conflict, type LocalDoc, type LocalStore } from '../lib/store';
import { conflictParentType, docName, resolveConflict, resolveParentConflict, type KonfliktWahl } from '../lib/sync';
import { fmt, useT } from './ui';

/**
 * Abgleich-Konflikte: dasselbe Dokument wurde auf zwei Geräten geändert.
 * Nichts wird still überschrieben; der SL sieht die Unterschiede und entscheidet.
 */

const L = {
  de: {
    knopf: '{n} Konflikt(e) lösen', titel: 'Abgleich-Konflikte', schliessen: 'Schließen', keine: 'Keine Konflikte. Alles ist abgeglichen.',
    erklaerung: 'Diese Änderungen brauchen eine Entscheidung, bevor sie abgeglichen werden können. Deine lokale Fassung bleibt bis dahin erhalten.',
    fremd: 'Dieser Eintrag gehört einem anderen Spielleiter-Konto (vermutlich wurde auf diesem Gerät das Konto gewechselt).',
    feld: 'Feld', meine: 'Meine Fassung (dieses Gerät)', server: 'Fassung vom Server', geloescht: 'gelöscht', leer: '(leer)',
    lokal: 'Meine behalten', serverNehmen: 'Server übernehmen', kopie: 'Beide behalten', alsKopie: 'Als eigene Kopie behalten', verwerfen: 'Meine verwerfen',
    kopieZusatz: ' (Kopie)', ohneName: 'ohne Titel', gleich: 'Keine inhaltlichen Unterschiede.',
    parent: 'Das übergeordnete Dokument ist gelöscht, fehlt oder kann nicht verwendet werden. Ordne deinen Eintrag einem bestehenden Ziel zu.',
    kinder: 'Die Löschung würde weitere Einträge ausblenden, die auf dem Server noch vorhanden sind. Nimm die Löschung zurück und prüfe diese Einträge zuerst.',
    zuruecknehmen: 'Löschung zurücknehmen', ziel: 'Neues Ziel', zielWaehlen: 'Ziel auswählen', zuordnen: 'Zuordnen und behalten',
    keinZiel: 'Kein passendes Ziel vorhanden. Lege zuerst eine Kampagne bzw. ein Abenteuer desselben Systems an. Der Eintrag bleibt hier erhalten.',
    alsWurzel: 'Ohne übergeordnetes Dokument behalten', exportieren: 'Lokalen Eintrag exportieren',
    groesse: 'Dieser Eintrag ist größer als {n} MiB und bleibt deshalb lokal. Verkleinere ihn im Editor; andere Einträge werden weiterhin abgeglichen.',
    erneut: 'Erneut prüfen', fehler: 'Die Entscheidung konnte nicht gespeichert werden. Bitte erneut versuchen.',
    zielFehler: 'Das Ziel ist nicht mehr verfügbar oder würde einen Kreis erzeugen. Bitte ein anderes Ziel auswählen.',
    szene: 'Szene', nsc: 'NSC', quest: 'Quest', abenteuer: 'Abenteuer', kampagne: 'Kampagne', begegnung: 'Begegnung', sitzung: 'Spielabend', held: 'Held',
  },
  en: {
    knopf: 'Resolve {n} conflict(s)', titel: 'Sync conflicts', schliessen: 'Close', keine: 'No conflicts. Everything is in sync.',
    erklaerung: 'These changes need a decision before they can be synchronized. Your local version is kept until then.',
    fremd: 'This entry belongs to another GM account (probably the account was switched on this device).',
    feld: 'Field', meine: 'My version (this device)', server: 'Server version', geloescht: 'deleted', leer: '(empty)',
    lokal: 'Keep mine', serverNehmen: 'Take server', kopie: 'Keep both', alsKopie: 'Keep as my own copy', verwerfen: 'Discard mine',
    kopieZusatz: ' (copy)', ohneName: 'untitled', gleich: 'No differences in content.',
    parent: 'The parent document was deleted, is missing or cannot be used. Assign your entry to an existing destination.',
    kinder: 'Deleting this document would hide other entries still present on the server. Undo the deletion and review those entries first.',
    zuruecknehmen: 'Undo deletion', ziel: 'New destination', zielWaehlen: 'Choose destination', zuordnen: 'Assign and keep',
    keinZiel: 'No matching destination exists. Create a campaign or adventure using the same game system first. Your entry is kept here.',
    alsWurzel: 'Keep without a parent document', exportieren: 'Export local entry',
    groesse: 'This entry exceeds {n} MiB and is kept locally. Reduce its size in the editor; other entries will continue to synchronize.',
    erneut: 'Check again', fehler: 'Your decision could not be saved. Please try again.',
    zielFehler: 'The destination is no longer available or would create a cycle. Please choose another destination.',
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
  const db = store;
  const anzahl = useLive(() => db.conflicts.count(), [db.name], 0);
  const [offen, setOffen] = useState(false);
  if (anzahl === 0 && !offen) return null;
  return (
    <>
      {anzahl > 0 && <button type="button" className="konflikt-knopf" onClick={() => setOffen(true)}>{fmt(l.knopf, { n: anzahl })}</button>}
      {/* Außerhalb der Navigation rendern, damit Farben und Schrift der Seite gelten. */}
      {offen && createPortal(<KonflikteDialog db={db} l={l} onClose={() => setOffen(false)} />, document.body)}
    </>
  );
}

function KonflikteDialog({ db, l, onClose }: { db: LocalStore; l: Lx; onClose(): void }) {
  const liste = useLive(() => db.conflicts.toArray(), [db.name], [] as Conflict[]);
  return (
    <div className="lesemodus konflikte" role="dialog" aria-modal="true" aria-label={l.titel}>
      <div className="row">
        <h2 className="grow" style={{ margin: 0 }}>{l.titel}</h2>
        <button type="button" onClick={onClose}>{l.schliessen}</button>
      </div>
      {liste.length === 0 ? <p>{l.keine}</p> : <p className="muted" style={{ margin: 0 }}>{l.erklaerung}</p>}
      {liste.map((c) => <KonfliktKarte key={c.id} db={db} c={c} l={l} />)}
    </div>
  );
}

function exportLocal(doc: LocalDoc, name: string) {
  const { id, type, system, parentId, data } = doc;
  const blob = new Blob([JSON.stringify({ format: AUSTAUSCH_FORMAT, version: AUSTAUSCH_VERSION, art: 'backup',
    titel: name, exportiertAm: new Date().toISOString(), docs: [{ id, type, system, parentId, data }], bibliothek: [] }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = austauschDateiname(name);
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function KonfliktKarte({ db, c, l }: { db: LocalStore; c: Conflict; l: Lx }) {
  const current = useLive(async () => await db.docs.get(c.id) ?? c.local, [db.name, c.id, c.local.changedAt], c.local);
  const originalParent = useLive(() => current.parentId ? db.docs.get(current.parentId) : Promise.resolve(undefined), [db.name, current.parentId], undefined);
  const parentType = conflictParentType(current, originalParent);
  const parents = useLive(() => db.docs.filter((d) => !d.deleted && d.id !== current.id && d.type === parentType && d.system === current.system).toArray(),
    [db.name, current.id, current.system, parentType], [] as LocalDoc[]);
  const [ziel, setZiel] = useState('');
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const art = (l as Record<string, string>)[current.type] ?? current.type;
  const name = docName(current) || docName(c.server) || l.ohneName;
  const lokal = current.data;
  const server = c.server?.data ?? {};
  const felder = [...new Set([...Object.keys(lokal), ...Object.keys(server)])].filter((k) => JSON.stringify(lokal[k]) !== JSON.stringify(server[k]));
  const ausfuehren = async (action: () => Promise<unknown>) => {
    setLaeuft(true); setFehler('');
    try { await action(); }
    catch (error) { setFehler(error instanceof Error && error.message === 'ungueltiges-ziel' ? l.zielFehler : l.fehler); }
    finally { setLaeuft(false); }
  };
  const waehle = (w: KonfliktWahl) => void ausfuehren(() => resolveConflict(db, c.id, w, l.kopieZusatz));
  return (
    <section className="panel konflikt" aria-label={`${art}: ${name}`}>
      <h3 style={{ margin: 0 }}>{art}: {name}</h3>
      {c.reason === 'parent' && <p className="warn-text">{c.parent?.reason === 'kinder' ? l.kinder : l.parent}</p>}
      {c.reason === 'groesse' && <p className="warn-text">{fmt(l.groesse, { n: SYNC_MAX_BYTES / 1024 / 1024 })}</p>}
      {c.reason === 'fremd' ? (
        <p className="warn-text" style={{ margin: 0 }}>{l.fremd}</p>
      ) : felder.length === 0 && current.deleted === c.server?.deleted ? (
        <p className="muted" style={{ margin: 0 }}>{l.gleich}</p>
      ) : (
        <table className="konflikt-tabelle">
          <thead><tr><th>{l.feld}</th><th>{l.meine}</th><th>{l.server}</th></tr></thead>
          <tbody>
            {current.deleted !== (c.server?.deleted ?? false) && (
              <tr><th>–</th><td>{current.deleted ? l.geloescht : '✓'}</td><td>{c.server?.deleted ? l.geloescht : '✓'}</td></tr>
            )}
            {felder.map((k) => (
              <tr key={k}><th>{k}</th><td>{kurz(lokal[k], l.leer)}</td><td>{kurz(server[k], l.leer)}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      {fehler && <p className="error" role="alert">{fehler}</p>}
      <fieldset disabled={laeuft} style={{ border: 0, padding: 0, margin: 0 }}>
      <div className="row">
        {c.reason === 'parent' ? (
          <>
            {current.deleted ? (
              c.server && <button type="button" className="primary" onClick={() => waehle('server')}>{l.zuruecknehmen}</button>
            ) : parentType === null ? (
              <button type="button" className="primary" onClick={() => void ausfuehren(() => resolveParentConflict(db, c.id, null))}>{l.alsWurzel}</button>
            ) : parents.length > 0 ? (
              <>
                <label className="field">{l.ziel}
                  <select value={ziel} onChange={(e) => setZiel(e.target.value)}>
                    <option value="">{l.zielWaehlen}</option>
                    {parents.map((p) => <option key={p.id} value={p.id}>{docName(p) || l.ohneName}</option>)}
                  </select>
                </label>
                <button type="button" className="primary" disabled={!parents.some((p) => p.id === ziel)}
                  onClick={() => void ausfuehren(() => resolveParentConflict(db, c.id, ziel))}>{l.zuordnen}</button>
              </>
            ) : <p>{l.keinZiel}</p>}
            <button type="button" onClick={() => exportLocal(current, name)}>{l.exportieren}</button>
          </>
        ) : c.reason === 'groesse' ? (
          <>
            <button type="button" onClick={() => exportLocal(current, name)}>{l.exportieren}</button>
            <button type="button" onClick={() => waehle('lokal')}>{l.erneut}</button>
          </>
        ) : c.reason === 'fremd' ? (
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
      </fieldset>
    </section>
  );
}
