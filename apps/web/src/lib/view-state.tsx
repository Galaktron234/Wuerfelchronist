import { useEffect, useState } from 'react';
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
  const [selected, select] = useViewItem();
  const current = selected ? items.find((item) => item.id === selected) ?? null : items[0] ?? null;
  useEffect(() => {
    if (!selected && items[0]) select(items[0].id, true);
  }, [selected, items[0]?.id]);
  return { aktuell: current, warten: !!selected && !current, waehle: select, neu: select };
}

export function SelectionPending() {
  const { locale } = useApp();
  return <p className="panel muted grow" role="status">{locale === 'de'
    ? 'Der ausgewählte Eintrag ist nicht verfügbar. Warte auf den Abgleich oder wähle einen Eintrag aus der Liste.'
    : 'The selected entry is unavailable. Wait for synchronization or select an entry from the list.'}</p>;
}

export function ViewLoading({ title }: { title: string }) {
  const { locale } = useApp();
  return <><header className="page-header"><h1>{title}</h1></header><p className="panel muted" role="status">{locale === 'de' ? 'Ansicht wird geladen …' : 'Loading view …'}</p></>;
}
