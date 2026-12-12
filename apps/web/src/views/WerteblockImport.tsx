import type { LibraryEntry, SystemId } from '@wuerfelchronist/shared';
import { useState } from 'react';
import { api } from '../lib/api';
import { useApp } from '../lib/app-context';
import { useDraft } from '../lib/drafts';
import { CheckBox, type Check } from './Library';

interface ParseResponse {
  preview: LibraryEntry;
  recognized: string[];
  unsure: string[];
  check: Check;
}

const KURZ: Record<string, string> = { name: 'Name', lep: 'LeP', asp: 'AsP', kap: 'KaP', ini: 'INI', sk: 'SK', zk: 'ZK', gs: 'GS', rs: 'RS', be: 'BE', angriffe: 'Angriffe', zauber: 'Zauber', liturgien: 'Liturgien', typus: 'Typus', sonderfertigkeiten: 'Sonderfertigkeiten', ac: 'AC', hp: 'HP', cr: 'CR', speed: 'Speed' };
/** Interne Feldpfade (eigenschaften.MU, abilities.str) als lesbare Kürzel. */
function feldname(pfad: string): string {
  const letzter = pfad.split('.').pop() ?? pfad;
  if (pfad.startsWith('eigenschaften.')) return letzter;
  if (pfad.startsWith('abilities.')) return letzter.toUpperCase();
  return KURZ[letzter] ?? letzter;
}

type StatKind = 'kreatur' | 'nsc';
export function WerteblockImport({ system, initialKind = 'kreatur', onSaved }: { system: SystemId; initialKind?: StatKind; onSaved(kind: StatKind): void }) {
  const [kind, setKind] = useState<StatKind>(initialKind);
  const { t, user, locale } = useApp();
  const [text, setText, clearText] = useDraft(`bibliothek/${system}/import/text`);
  const [result, setResult] = useState<ParseResponse | null>(null);
  const [sourceTitle, setSourceTitle, clearSourceTitle] = useDraft(`bibliothek/${system}/import/quelle`);
  const [page, setPage, clearPage] = useDraft(`bibliothek/${system}/import/seite`);
  const [reason, setReason, clearReason] = useDraft(`bibliothek/${system}/import/begruendung`);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function parse() {
    if (busy) return;
    setBusy(true);
    setMessage('');
    setError('');
    setResult(null);
    try { setResult(await api<ParseResponse>('/api/library/parse', { method: 'POST', body: { system, text }, accountId: user.id })); }
    catch { setError(locale === 'de' ? 'Werteblock konnte nicht gelesen werden. Prüfe den Text und die Verbindung und versuche es erneut.' : 'The stat block could not be read. Check the text and connection and try again.'); }
    finally { setBusy(false); }
  }

  async function save(withRuling: boolean) {
    if (!result || busy) return;
    setBusy(true);
    setMessage('');
    setError('');
    const id = `${system}:eigen:${crypto.randomUUID()}`;
    const open = result.check.issues.filter((i) => !i.ruling);
    const entry: LibraryEntry = {
      ...result.preview,
      kind,
      id,
      source: sourceTitle ? { title: sourceTitle, page: page || undefined } : undefined,
      rulings: withRuling
        ? open.map((i) => ({ ruleId: i.ruleId, targetId: id, path: i.path, reason, author: user.displayName, decidedAt: new Date().toISOString() }))
        : [],
    };
    try {
      const r = await api<{ check: Check }>(`/api/library/${encodeURIComponent(id)}`, { method: 'PUT', body: entry, accountId: user.id });
      setResult({ ...result, check: r.check });
      setMessage(t('wb.gespeichert'));
      clearText(text);
      clearSourceTitle(sourceTitle);
      clearPage(page);
      clearReason(reason);
      onSaved(kind);
    } catch { setError(locale === 'de' ? 'Nicht gespeichert. Prüfe die Werte und die Verbindung; der Entwurf bleibt hier erhalten.' : 'Not saved. Check the values and connection; your draft is retained here.'); }
    finally { setBusy(false); }
  }

  const hasOpen = result ? result.check.issues.some((i) => !i.ruling) : false;
  return (
    <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 14, borderWidth: 2 }} aria-labelledby="wb-h">
      <h2 id="wb-h">{t('bib.werteblock')}</h2>
      {system === 'dsa5' && <label className="field">{locale === 'de' ? 'Art des Werteblocks' : 'Stat block type'}
        <select value={kind} disabled={busy} onChange={(event) => setKind(event.target.value === 'nsc' ? 'nsc' : 'kreatur')}>
          <option value="kreatur">{locale === 'de' ? 'Kreatur' : 'Creature'}</option>
          <option value="nsc">{locale === 'de' ? 'NSC' : 'NPC'}</option>
        </select>
      </label>}
      <div className="row" style={{ alignItems: 'stretch' }}>
        <label className="field" style={{ flex: '1 1 300px' }}>
          {t('wb.text')}
          <textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        {result && (
          <div style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong>{result.preview.name || '–'}</strong>
            <div><span className="label">{t('wb.erkannt')}</span><div>{result.recognized.map(feldname).join(', ') || '–'}</div></div>
            {result.unsure.length > 0 && (
              <div><span className="label">{t('wb.unsicher')}</span><div>{result.unsure.map(feldname).join(', ')}</div></div>
            )}
            <CheckBox check={result.check} />
          </div>
        )}
      </div>
      <div className="row">
        <button type="button" onClick={parse} disabled={busy || !text.trim()}>{t('wb.erkennen')}</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {result && (
        <>
          <div className="row">
            <label className="field grow">{t('wb.quelleTitel')}<input value={sourceTitle} onChange={(e) => setSourceTitle(e.target.value)} /></label>
            <label className="field">{t('wb.seite')}<input value={page} onChange={(e) => setPage(e.target.value)} style={{ width: 90 }} /></label>
          </div>
          {hasOpen && (
            <label className="field">{t('wb.grund')}<input value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          )}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            {message && <span className="ok" role="status">{message}</span>}
            {hasOpen ? (
              <button type="button" className="primary" disabled={busy || !reason.trim() || !sourceTitle.trim()} onClick={() => save(true)}>{t('wb.entscheid')}</button>
            ) : (
              <button type="button" className="primary" disabled={busy || !sourceTitle.trim()} onClick={() => save(false)}>{t('wb.speichern')}</button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
