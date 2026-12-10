import { GLOBAL_MUSTER_FORMAT, pruefeGlobalStand, type GlobalMusterStand } from '@wuerfelchronist/shared';

export interface GlobalStatus {
  stand: GlobalMusterStand | null;
  status: 'leer' | 'cache' | 'aktuell' | 'nur-online' | 'fehler';
  laedt: boolean;
}

/** Injectable I/O keeps cache/race behaviour testable without camera or IndexedDB. */
export function globalerMusterCache(io: {
  lesen(): Promise<unknown>;
  speichern(stand: GlobalMusterStand): Promise<unknown>;
  abrufen(konto: string, revision: string | undefined, signal?: AbortSignal): Promise<unknown>;
}) {
  let state: GlobalStatus = { stand: null, status: 'leer', laedt: false };
  const listeners = new Set<() => void>();
  const publish = (next: Partial<GlobalStatus>) => {
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  };
  const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
  const snapshot = () => state;
  let cached: Promise<void> | null = null;
  let request = 0;
  let schreibt: Promise<unknown> = Promise.resolve();
  let laufend: { konto: string; signal?: AbortSignal; done: Promise<void> } | null = null;

  function laden(konto: string, signal?: AbortSignal): Promise<void> {
    if (!konto || signal?.aborted) return Promise.resolve();
    if (laufend?.konto === konto && !laufend.signal?.aborted) return laufend.done;
    const id = ++request;
    publish({ laedt: true });
    const done = (async () => {
      cached ??= io.lesen().then((r) => {
        const stand = pruefeGlobalStand(r);
        if (stand && !state.stand) publish({ stand, status: 'cache' });
      }).catch(() => { cached = null; });
      try {
        await cached;
        if (signal?.aborted || id !== request) return;
        const raw = await io.abrufen(konto, state.stand?.revision, signal);
        if (signal?.aborted || id !== request) return;
        const r = raw as { format?: unknown; revision?: unknown; unveraendert?: unknown } | null;
        // A revision match avoids downloading the complete library again.
        const unveraendert = r?.format === GLOBAL_MUSTER_FORMAT && r.unveraendert === true && state.stand && r.revision === state.stand.revision;
        const stand = unveraendert ? state.stand : pruefeGlobalStand(raw);
        if (!stand) throw new Error('Unbekanntes Würfelmerkmalsformat');
        publish({ stand, status: 'aktuell' });
        // Serialize writes, including across account switches with a late response.
        const write = schreibt.catch(() => undefined).then(() => io.speichern(stand));
        schreibt = write;
        try { await write; }
        catch { if (id === request) publish({ status: 'nur-online' }); }
      } catch {
        if (!signal?.aborted && id === request) publish({ status: 'fehler' });
      } finally {
        if (id === request) { laufend = null; publish({ laedt: false }); }
      }
    })();
    laufend = { konto, signal, done };
    return done;
  }
  return { laden, subscribe, snapshot };
}
