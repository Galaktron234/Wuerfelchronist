import type { LibraryEntry, SystemId } from '@wuerfelchronist/shared';
import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { useApp } from '../lib/app-context';
import { useLive } from '../lib/docs';
import { store } from '../lib/store';

/** Kleine gemeinsame Bausteine für die Abenteuer-Bereiche. */

/** Texte eines Bereichs in der eingestellten Sprache. */
export function useT<D extends Record<string, string>>(dict: { de: D; en: { [K in keyof D]: string } }): D {
  const { locale } = useApp();
  return dict[locale] as D;
}

export const fmt = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(p[k] ?? ''));

export function CloseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" focusable="false">
      <path d="m6 6 12 12M18 6 6 18" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Field({ label, value, onChange, placeholder, type = 'text', width }: {
  label: string;
  value: string | number;
  onChange(v: string): void;
  placeholder?: string;
  type?: 'text' | 'number';
  width?: number | string;
}) {
  return (
    <label className="field" style={{ width }}>
      {label}
      <input type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** Textfeld, das mit dem Inhalt wächst. */
export function TextBlock({ label, value, onChange, placeholder, tone, rows = 3 }: {
  label: string;
  value: string;
  onChange(v: string): void;
  placeholder?: string;
  tone?: 'vorlesen' | 'geheim';
  rows?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return (
    <label className={`field block ${tone ?? ''}`}>
      <span className="label">{label}</span>
      <textarea ref={ref} rows={rows} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** Knopf mit Nachfrage im Knopf selbst (keine Browser-Dialoge). */
export function ConfirmButton({ label, confirm, onConfirm }: { label: string; confirm: string; onConfirm(): void }) {
  const { locale } = useApp();
  const [ask, setAsk] = useState(false);
  if (!ask) return <button type="button" onClick={() => setAsk(true)}>{label}</button>;
  return (
    <span className="row" style={{ gap: 6 }}>
      <span>{confirm}</span>
      <button type="button" className="primary" onClick={() => { setAsk(false); onConfirm(); }}>{label}</button>
      <button type="button" aria-label={locale === 'de' ? 'Abbrechen' : 'Cancel'} onClick={() => setAsk(false)}><CloseIcon /></button>
    </span>
  );
}

const P = {
  de: { suche: 'Suchen …', keine: 'Nichts gefunden.', quelle: 'Quelle', ohneQuelle: 'ohne Quelle' },
  en: { suche: 'Search …', keine: 'Nothing found.', quelle: 'Source', ohneQuelle: 'no source' },
};

/** Auswahl aus der Bibliothek (lokaler Speicher, funktioniert offline). */
export function LibraryPicker({ system, kinds, onPick, label, autoFocus }: {
  system: SystemId;
  kinds: string[];
  onPick(e: LibraryEntry): void;
  label: string;
  autoFocus?: boolean;
}) {
  const l = useT(P);
  const [q, setQ] = useState('');
  const listId = useId();
  const showResults = q.trim() !== '';
  const hits = useLive(
    async () => {
      const needle = q.trim().toLowerCase();
      const all = (await Promise.all(kinds.map((k) => store.library.where('[system+kind]').equals([system, k]).toArray()))).flat();
      const filtered = needle
        ? all.filter((e) => e.name.toLowerCase().includes(needle) || e.entry.tags.some((t) => t.toLowerCase().includes(needle)))
        : all;
      filtered.sort((a, b) => {
        const ax = a.name.toLowerCase().startsWith(needle) ? 0 : 1;
        const bx = b.name.toLowerCase().startsWith(needle) ? 0 : 1;
        return ax - bx || a.name.localeCompare(b.name);
      });
      return filtered.slice(0, 30);
    },
    [q, system, kinds.join(',')],
    [],
  );
  return (
    <div className="picker">
      <input type="search" aria-label={label} placeholder={`${label} – ${l.suche}`} value={q} autoFocus={autoFocus} onChange={(e) => setQ(e.target.value)} aria-controls={showResults ? listId : undefined} />
      {showResults && (
        <ul id={listId} className="picker-list" role="listbox" aria-label={label}>
          {hits.length === 0 && <li className="muted" style={{ padding: 8 }}>{l.keine}</li>}
          {hits.map((h) => (
            <li key={h.id} role="option" aria-selected={false}>
              <button type="button" onClick={() => { onPick(h.entry); setQ(''); }}>
                <strong>{h.name}</strong>
                <span className="muted">{h.entry.source ? h.entry.source.title : l.ohneQuelle}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="block-section">
      <div className="row" style={{ marginBottom: 8 }}>
        <h3 className="grow" style={{ margin: 0 }}>{title}</h3>
        {actions}
      </div>
      {children}
    </section>
  );
}

/**
 * Eingabefeld für Werte, die asynchron gespeichert werden (z. B. INI oder LeP im Kampf):
 * zeigt beim Tippen sofort den eigenen Stand und übernimmt fremde Änderungen erst,
 * wenn das Feld nicht im Fokus ist. So gehen keine Tastenanschläge verloren.
 */
export function LiveInput({ value, onCommit, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: string | number; onCommit(v: string): void }) {
  const [lokal, setLokal] = useState(String(value));
  const fokus = useRef(false);
  useEffect(() => {
    if (!fokus.current) setLokal(String(value));
  }, [value]);
  return (
    <input {...rest} value={lokal}
      onFocus={(e) => { fokus.current = true; rest.onFocus?.(e); }}
      onBlur={(e) => { fokus.current = false; setLokal(String(value)); rest.onBlur?.(e); }}
      onChange={(e) => { setLokal(e.target.value); onCommit(e.target.value); }} />
  );
}
