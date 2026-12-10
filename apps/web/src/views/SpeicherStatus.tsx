import { useState, useSyncExternalStore } from 'react';
import { autosaveRevision, failedAutosaves, flushAutosaves, subscribeAutosaves } from '../lib/autosave';
import { useApp } from '../lib/app-context';
import type { LocalStore } from '../lib/store';

export function SpeicherStatus({ db }: { db: LocalStore }) {
  const { locale } = useApp();
  useSyncExternalStore(subscribeAutosaves, autosaveRevision, autosaveRevision);
  const [busy, setBusy] = useState(false);
  if (!failedAutosaves(db)) return null;
  const retry = async () => {
    setBusy(true);
    try { await flushAutosaves(db); } catch { /* The retained queue keeps the warning visible. */ }
    finally { setBusy(false); }
  };
  return <div className="error row" role="alert">
    <span className="grow">{locale === 'de'
      ? 'Änderungen konnten nicht gespeichert werden. Lass diese Seite geöffnet, prüfe den freien Gerätespeicher und versuche es erneut. Deine Entwürfe bleiben verfügbar.'
      : 'Changes could not be saved. Keep this page open, check free device storage and try again. Your drafts are retained.'}</span>
    <button type="button" disabled={busy} onClick={() => void retry()}>{locale === 'de' ? 'Erneut speichern' : 'Retry saving'}</button>
  </div>;
}
