import { useSyncExternalStore } from 'react';
import Dexie from 'dexie';
import { globalerWert, type GlobalMusterStand, type WuerfelArt, type GlobalMuster } from '@wuerfelchronist/shared';
import { api } from '../api';
import type { Bild } from './bild';
import { globaleDrehungen, type Lage } from './lesen';
import { globalerMusterCache } from './global-stand';

// A separate, origin-wide cache holds only the reviewed global descriptors. No personal data.
const cache = new Dexie('wuerfelchronist-globale-wuerfelmuster');
cache.version(1).stores({ staende: 'key' });
const staende = cache.table<{ key: string; stand: GlobalMusterStand }, string>('staende');
const dienst = globalerMusterCache({
  lesen: async () => (await staende.get('aktuell'))?.stand,
  speichern: (stand) => staende.put({ key: 'aktuell', stand }),
  abrufen: (konto, revision, signal) => api<unknown>(`/api/wuerfelmuster${revision ? `?revision=${encodeURIComponent(revision)}` : ''}`, { accountId: konto, signal }),
});
export const useGlobaleMuster = () => useSyncExternalStore(dienst.subscribe, dienst.snapshot, dienst.snapshot);
export const ladeGlobaleMuster = dienst.laden;

export function globalLesen(bild: Bild, lage: Lage, art: WuerfelArt): { wert: number; guete: number } | null {
  const muster = dienst.snapshot().stand?.muster.filter((m) => m.art === art) ?? [];
  if (new Set(muster.map((m) => m.wert)).size < 2) return null;
  return globalerWert(globaleDrehungen(bild, lage, art), muster, art);
}

export function teileGlobalesMuster(konto: string, muster: GlobalMuster, signal?: AbortSignal) {
  return api<{ status: 'eingereicht' | 'wartend' | 'freigegeben' }>('/api/wuerfelmuster', { method: 'POST', body: muster, accountId: konto, signal });
}
