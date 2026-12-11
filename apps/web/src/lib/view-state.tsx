import { useEffect, useRef, useState } from 'react';
import { useApp } from './app-context';
import type { Doc } from './docs';

export function useViewTab<T extends string>(initial: T, allowed: readonly T[]): [T, (next: T) => void] {
  const { view, setView } = useApp();
  const [local, setLocal] = useState(initial);
  const value = setView ? view?.tab : local;
  const tab = allowed.includes(value as T) ? value as T : initial;
  return [tab, (next) => { if (setView) setView({ tab: next, item: null }); else setLocal(next); }];
}

export function useViewItem(): [string | null, (next: string | null, replace?: boolean) => void] {
  const { view, setView } = useApp();
  const [local, setLocal] = useState<string | null>(null);
  return [setView ? view?.item ?? null : local, (next, replace = false) => {
    if (setView) setView({ item: next }, { replace }); else setLocal(next);
  }];
}

/** Never edit the first record in place of a requested, still missing record. */
export function useViewSelection<T>(items: Doc<T>[]) {
  const { navigationPending } = useApp();
  const [selected, select] = useViewItem();
  const [creating, setCreating] = useState(false);
  const [fehler, setFehler] = useState(false);
  const writing = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const busy = creating || !!navigationPending;
  const current = selected ? items.find((item) => item.id === selected) ?? null : items[0] ?? null;
  useEffect(() => {
    if (!busy && !selected && items[0]) select(items[0].id, true);
  }, [busy, selected, items[0]?.id]);
  const neu = async (id: string, save: () => Promise<void>): Promise<void> => {
    if (writing.current || navigationPending) return;
    writing.current = true;
    setCreating(true);
    setFehler(false);
    try {
      await save();
      if (alive.current) select(id);
    } catch { if (alive.current) setFehler(true); }
    finally { writing.current = false; if (alive.current) setCreating(false); }
  };
  // A new record and the subsequent route change both have asynchronous writes.
  // Hide the previous editor before either await can let input reach the wrong ID.
  return { aktuell: busy ? null : current, warten: busy || !!selected && !current, busy, fehler,
    waehle: (id: string) => { if (!writing.current && !navigationPending) select(id); }, neu };
}

export function SelectionPending({ busy = false }: { busy?: boolean }) {
  const { locale } = useApp();
  if (busy) return <p className="panel muted grow" role="status">{locale === 'de' ? 'Eintrag wird vorbereitet …' : 'Preparing entry …'}</p>;
  return <p className="panel muted grow" role="status">{locale === 'de'
    ? 'Der ausgewählte Eintrag ist nicht verfügbar. Warte auf den Abgleich oder wähle einen Eintrag aus der Liste.'
    : 'The selected entry is unavailable. Wait for synchronization or select an entry from the list.'}</p>;
}

export function SelectionError() {
  const { locale } = useApp();
  return <p className="error" role="alert">{locale === 'de'
    ? 'Der Eintrag konnte nicht angelegt werden. Versuche es erneut.'
    : 'The entry could not be created. Please try again.'}</p>;
}

export function ViewLoading({ title }: { title: string }) {
  const { locale } = useApp();
  return <><header className="page-header"><h1>{title}</h1></header><p className="panel muted" role="status">{locale === 'de' ? 'Ansicht wird geladen …' : 'Loading view …'}</p></>;
}
