import { useState, useSyncExternalStore } from 'react';
import { applyRecoveredAutosave, autosaveRevision, discardRecoveredAutosave, failedAutosaves, flushAutosaves, recoverableAutosaves, restoreAutosaves, subscribeAutosaves, type AutosaveRecovery } from '../lib/autosave';
import { useApp } from '../lib/app-context';
import type { LocalStore } from '../lib/store';
import { ConfirmButton } from './ui';

function downloadDraft(draft: AutosaveRecovery): void {
  const url = URL.createObjectURL(new Blob([draft.raw], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `wuerfelchronist-entwurf-${(draft.id || 'wiederherstellung').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SpeicherStatus({ db }: { db: LocalStore }) {
  const { locale } = useApp();
  useSyncExternalStore(subscribeAutosaves, autosaveRevision, autosaveRevision);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);
  const failed = failedAutosaves(db);
  const recoveries = recoverableAutosaves(db);
  if (!failed && !recoveries.length) return null;
  const de = locale === 'de';
  const retry = async () => {
    setBusy(true); setChanged(false);
    try { await flushAutosaves(db); } catch { /* The retained queue keeps the warning visible. */ }
    await restoreAutosaves(db);
    setBusy(false);
  };
  const accept = async (name: string) => {
    setBusy(true);
    try { setChanged(!await applyRecoveredAutosave(db, name)); }
    finally { setBusy(false); }
  };
  const reason = {
    overlap: de ? 'Derselbe Inhalt wurde inzwischen auch anderweitig geändert. Vergleiche beide Fassungen.' : 'The same content changed elsewhere. Compare both versions.',
    missing: de ? 'Das zugehörige Dokument fehlt. Der Entwurf bleibt in diesem Tab gesichert.' : 'The original document is missing. This tab retains the draft.',
    deleted: de ? 'Das zugehörige Dokument wurde gelöscht. Es wird nicht automatisch wieder angelegt.' : 'The original document was deleted and will not be recreated automatically.',
    conflict: de ? 'Löse zuerst den angezeigten Abgleich-Konflikt und wiederhole anschließend die Wiederherstellung.' : 'Resolve the sync conflict first, then retry draft recovery.',
    invalid: de ? 'Diese Entwurfssicherung konnte nicht gelesen werden. Lade sie vor dem Verwerfen herunter.' : 'This draft backup could not be read. Download it before discarding it.',
    storage: de ? 'Der Browser erlaubt momentan keinen zuverlässigen Zugriff auf die Tabsicherung.' : 'The browser is not allowing reliable access to this tab’s backup.',
    write: de ? 'Die Wiederherstellung konnte nicht gespeichert werden. Der Entwurf bleibt erhalten.' : 'The recovered draft could not be saved. It has been retained.',
  };
  return <section className="error" role="alert" aria-label={de ? 'Ungesicherte Änderungen' : 'Unsaved changes'}>
    <div className="row">
      <span className="grow">{failed ? (de
        ? 'Änderungen konnten nicht gespeichert werden. Lass diesen Tab geöffnet und versuche es erneut. Wenn die Tabsicherung ebenfalls fehlgeschlagen ist, können offene Eingaben beim Neuladen verloren gehen.'
        : 'Changes could not be saved. Keep this tab open and retry. If the tab backup also failed, unfinished changes may be lost on reload.') : (de
        ? 'Einige Entwürfe brauchen deine Entscheidung, bevor sie wiederhergestellt werden können.'
        : 'Some drafts need your decision before they can be recovered.')}</span>
      <button type="button" disabled={busy} onClick={() => void retry()}>{de ? 'Erneut speichern' : 'Retry saving'}</button>
    </div>
    {changed && <p>{de ? 'Der gespeicherte Stand hat sich erneut geändert. Prüfe die aktualisierte Vorschau.' : 'The saved version changed again. Review the updated preview.'}</p>}
    {recoveries.map((saved) => <fieldset key={saved.key} disabled={busy} className="autosave-recovery">
      <legend>{String(saved.journal?.draft.titel ?? saved.journal?.draft.name ?? saved.id) || (de ? 'Entwurf' : 'Draft')}</legend>
      <p>{reason[saved.reason]}</p>
      {saved.reason === 'overlap' && saved.journal && saved.current && <details>
        <summary>{de ? 'Fassungen vergleichen' : 'Compare versions'}</summary>
        <table className="konflikt-tabelle"><thead><tr><th>{de ? 'Feld' : 'Field'}</th><th>{de ? 'Gespeicherter Stand' : 'Saved version'}</th><th>{de ? 'Entwurf dieses Tabs' : 'This tab’s draft'}</th></tr></thead>
          <tbody>{saved.fields?.map((field) => <tr key={field}><th>{field}</th><td>{JSON.stringify(saved.current!.data[field]) ?? '–'}</td><td>{JSON.stringify(saved.journal!.draft[field]) ?? '–'}</td></tr>)}</tbody>
        </table>
        <button type="button" onClick={() => void accept(saved.key)}>{de ? 'Entwurf übernehmen' : 'Apply this draft'}</button>
      </details>}
      {saved.raw && <div className="row">
        <button type="button" onClick={() => downloadDraft(saved)}>{de ? 'Entwurf herunterladen' : 'Download draft'}</button>
        <ConfirmButton label={de ? 'Entwurf verwerfen' : 'Discard draft'} confirm={de ? 'Nur diesen Entwurf verwerfen? Das Dokument bleibt erhalten.' : 'Discard only this draft? The document will be kept.'} onConfirm={() => discardRecoveredAutosave(db, saved.key)} />
      </div>}
    </fieldset>)}
  </section>;
}
