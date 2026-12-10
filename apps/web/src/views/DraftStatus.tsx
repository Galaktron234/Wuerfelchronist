import { useEffect, useSyncExternalStore } from 'react';
import { useApp } from '../lib/app-context';
import { draftConflicts, draftErrors, draftRevision, resolveDraft, retryDrafts, subscribeDrafts } from '../lib/drafts';

export function DraftStatus() {
  const { user, locale } = useApp();
  useSyncExternalStore(subscribeDrafts, draftRevision, draftRevision);
  const errors = useSyncExternalStore(subscribeDrafts, () => draftErrors(user.id), () => draftErrors(user.id));
  const conflicts = draftConflicts(user.id);
  useEffect(() => {
    if (!errors) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [errors]);
  if (!errors) return null;
  return <div className="warn" role="alert">
    {errors > conflicts.length && <>
    <span>{locale === 'de'
      ? 'Offene Eingaben konnten nicht zuverlässig auf diesem Gerät gesichert oder wiederhergestellt werden. Behalte diesen Tab geöffnet und kopiere wichtige Texte, bevor du neu lädst.'
      : 'Unfinished inputs could not be saved or restored reliably on this device. Keep this tab open and copy important text before reloading.'}</span>
    <button type="button" onClick={() => retryDrafts(user.id)}>{locale === 'de' ? 'Entwürfe erneut sichern' : 'Retry drafts'}</button>
    </>}
    {conflicts.map((conflict, index) => <details key={conflict.key} open>
      <summary>{locale === 'de' ? `Entwurf ${index + 1}: in einem anderen Tab geändert` : `Draft ${index + 1}: changed in another tab`}</summary>
      <p>{locale === 'de' ? 'Dein Text bleibt in diesem Tab auch beim Neuladen erhalten. Vergleiche beide Fassungen, bevor du den Tab schließt.' : 'Your text survives reloading this tab. Compare both versions before closing the tab.'}</p>
      <label className="field">{locale === 'de' ? 'Dieser Tab' : 'This tab'}<textarea readOnly rows={3} value={conflict.own} /></label>
      <label className="field">{locale === 'de' ? 'Gespeicherte Fassung' : 'Saved version'}<textarea readOnly rows={3} value={conflict.other} /></label>
      <div className="row">
        <button type="button" onClick={() => resolveDraft(user.id, conflict.key, 'own')}>{locale === 'de' ? 'Fassung dieses Tabs behalten' : 'Keep this tab’s version'}</button>
        <button type="button" onClick={() => resolveDraft(user.id, conflict.key, 'other')}>{locale === 'de' ? 'Gespeicherte Fassung übernehmen' : 'Use saved version'}</button>
      </div>
    </details>)}
  </div>;
}
