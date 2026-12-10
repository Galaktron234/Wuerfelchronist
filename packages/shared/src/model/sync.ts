/** Shared request limits; the browser batches uploads below the server's body limit. */
export const SYNC_MAX_CHANGES = 5000;
export const SYNC_MAX_BYTES = 20 * 1024 * 1024;

export interface ParentConflict {
  id: string;
  reason: 'fehlt' | 'geloescht' | 'fremd' | 'zyklus' | 'kinder';
}

export type SyncConflictReason = 'version' | 'fremd' | 'parent';
