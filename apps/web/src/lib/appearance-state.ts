import { AppearancePreferences, AppearanceState, DEFAULT_APPEARANCE } from '@wuerfelchronist/shared';
import { api, ApiError } from './api';
import { knownThemeId, normaliseThemeId } from './themes';

type Cache = AppearanceState & { pending: Partial<AppearancePreferences>; editId: string; migration: boolean };
export type AppearanceStatus = 'loading' | 'synced' | 'pending' | 'error';
export type AppearanceSnapshot = AppearanceState & { appearanceStatus: AppearanceStatus; appearanceStorageError: boolean };
export const appearanceKey = (accountId: string) => `wuerfelchronist.${accountId}.appearance`;
export const ACTIVE_APPEARANCE = 'wuerfelchronist.appearance.active';
const LEGACY_OWNER = 'wuerfelchronist.appearance.legacy-owner';
const ENDPOINT = '/api/preferences/appearance';
const FIELDS = ['themeId', 'allowAdventureTheme'] as const;
type IntentIds = Partial<Record<(typeof FIELDS)[number], string>>;
type Request = (url: string, init: { method?: string; body?: unknown; accountId: string; signal: AbortSignal }) => Promise<unknown>;

export function appearanceStorage(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

/** One serial request queue per mounted account. Pending choices survive reload/offline use. */
export class AppearanceController {
  private readonly storage: Storage | null;
  private readonly request: Request;
  private readonly online: () => boolean;
  private record: Cache;
  private status: AppearanceStatus = 'loading';
  private storageError = false;
  private snapshot: AppearanceSnapshot;
  private listeners = new Set<() => void>();
  private abort: AbortController | null = null;
  private running: Promise<void> | null = null;
  private intentIds: IntentIds = {};

  constructor(readonly accountId: string, options: { storage?: Storage | null; request?: Request; online?: () => boolean } = {}) {
    this.storage = options.storage === undefined ? appearanceStorage() : options.storage;
    this.request = options.request ?? api;
    this.online = options.online ?? (() => navigator.onLine);
    this.record = this.read() ?? { ...DEFAULT_APPEARANCE, revision: 0, pending: {}, editId: crypto.randomUUID(), migration: false };
    // The old browser-wide preference belongs only to the first authenticated account
    // on this upgraded browser, and never overwrites an existing server preference.
    try {
      const owner = this.storage?.getItem(LEGACY_OWNER);
      const legacy = this.storage?.getItem('wuerfelchronist.theme');
      if (!this.storage?.getItem(appearanceKey(accountId)) && !owner && knownThemeId(legacy)) {
        this.record = { ...this.record, themeId: normaliseThemeId(legacy), pending: { themeId: normaliseThemeId(legacy) }, migration: true };
        this.storage?.setItem(LEGACY_OWNER, accountId);
      }
    } catch { this.storageError = true; }
    this.snapshot = this.makeSnapshot();
    this.mergeIntents();
    this.persist();
  }

  getSnapshot = (): AppearanceSnapshot => this.snapshot;
  subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };

  private makeSnapshot(): AppearanceSnapshot {
    return { themeId: this.record.themeId, allowAdventureTheme: this.record.allowAdventureTheme, revision: this.record.revision,
      appearanceStatus: this.status, appearanceStorageError: this.storageError };
  }

  private publish(): void {
    this.snapshot = this.makeSnapshot();
    this.listeners.forEach((listener) => listener());
  }

  private read(): Cache | null {
    if (!this.storage) { this.storageError = true; return null; }
    try {
      const raw = this.storage.getItem(appearanceKey(this.accountId));
      if (!raw) return null;
      const value = JSON.parse(raw) as Record<string, unknown> | null;
      if (!value || typeof value !== 'object' || typeof value.editId !== 'string' || value.editId.length > 100) return null;
      const state = AppearanceState.safeParse({ themeId: value.themeId, allowAdventureTheme: value.allowAdventureTheme, revision: value.revision });
      const pending = AppearancePreferences.partial().safeParse(value.pending);
      return state.success && pending.success ? { ...state.data, pending: pending.data, editId: value.editId, migration: value.migration === true } : null;
    } catch { this.storageError = true; return null; }
  }

  private fresh(): Cache {
    // After a failed write, stale disk data must not replace the newer in-memory choice.
    if (!this.storageError) this.record = this.read() ?? this.record;
    this.mergeIntents();
    return this.record;
  }

  private intentKey(field: (typeof FIELDS)[number], kind: 'intent' | 'ack'): string {
    return `${appearanceKey(this.accountId)}.${kind}.${field}`;
  }

  private mergeIntents(): void {
    this.intentIds = {};
    if (!this.storage || this.storageError) return;
    const pending = { ...this.record.pending };
    try {
      for (const field of FIELDS) {
        const raw = this.storage.getItem(this.intentKey(field, 'intent'));
        if (!raw) continue;
        let intent: { id?: unknown; value?: unknown };
        try { intent = JSON.parse(raw) as typeof intent; } catch { continue; }
        if (!intent || typeof intent.id !== 'string' || intent.id.length > 100) continue;
        const patch = AppearancePreferences.partial().safeParse({ [field]: intent.value });
        if (!patch.success) continue;
        if (this.storage.getItem(this.intentKey(field, 'ack')) === intent.id) delete pending[field];
        else { Object.assign(pending, patch.data); this.intentIds[field] = intent.id; }
      }
    } catch { this.storageError = true; }
    this.record = { ...this.record, ...pending, pending };
  }

  private persist(): void {
    try {
      if (!this.storage) throw new Error('storage-unavailable');
      this.storage.setItem(appearanceKey(this.accountId), JSON.stringify(this.record));
      this.storageError = false;
    } catch { this.storageError = true; }
    this.publish();
  }

  set(patch: Partial<AppearancePreferences>): void {
    const change = AppearancePreferences.partial().parse(patch);
    const current = this.fresh();
    this.record = { ...current, ...change, pending: { ...current.pending, ...change }, editId: crypto.randomUUID(), migration: false };
    // Independent atomic keys prevent simultaneous edits in separate tabs from
    // erasing one another during a shared-cache read/modify/write. Each field has
    // one intent and one acknowledgement; this is a bounded journal, not a queue.
    try {
      for (const field of FIELDS) if (field in change)
        this.storage?.setItem(this.intentKey(field, 'intent'), JSON.stringify({ id: crypto.randomUUID(), value: change[field] }));
    } catch { this.storageError = true; }
    this.mergeIntents();
    this.status = 'pending';
    this.persist();
    void this.sync();
  }

  receiveStorage(): void {
    this.fresh();
    this.status = Object.keys(this.record.pending).length ? 'pending' : 'synced';
    this.publish();
    if (this.status === 'pending') void this.sync();
  }

  start(): void {
    if (this.abort) return;
    this.abort = new AbortController();
    void this.sync();
  }

  stop(): void {
    this.abort?.abort();
    this.abort = null;
    this.running = null;
  }

  sync = (): Promise<void> => {
    if (this.running) return this.running;
    const abort = this.abort;
    if (!abort || !this.online()) {
      this.status = 'pending';
      this.publish();
      return Promise.resolve();
    }
    const run = this.exchange(abort).finally(() => { if (this.running === run) this.running = null; });
    this.running = run;
    return run;
  };

  private async exchange(abort: AbortController): Promise<void> {
    try {
      // Bound conflict retries when several devices are actively editing preferences.
      for (let attempt = 0; attempt < 5; attempt++) {
        const before = this.fresh();
        const remote = AppearanceState.parse(await this.request(ENDPOINT, { accountId: this.accountId, signal: abort.signal }));
        if (abort.signal.aborted) return;
        let current = this.fresh();
        // A newer acknowledgement in another tab makes this GET stale. A restored
        // database may legitimately have a lower revision, so do not compare clocks.
        if (current.revision !== before.revision) continue;
        if (current.migration && remote.revision > 0) current = { ...current, pending: {}, migration: false };
        this.record = { ...current, ...remote, ...current.pending, migration: false };
        this.status = Object.keys(current.pending).length ? 'pending' : 'synced';
        this.persist();
        if (this.status === 'synced') return;

        const sent = this.record;
        const sentIds = { ...this.intentIds };
        let saved: AppearanceState;
        try {
          saved = AppearanceState.parse(await this.request(ENDPOINT, {
            method: 'PUT', accountId: this.accountId, signal: abort.signal,
            body: { themeId: sent.themeId, allowAdventureTheme: sent.allowAdventureTheme, revision: sent.revision },
          }));
        } catch (error) {
          if (error instanceof ApiError && error.status === 409 && error.code === 'darstellung-geaendert') continue;
          throw error;
        }
        if (abort.signal.aborted) return;
        current = this.fresh();
        if (current.revision > saved.revision) continue;
        const pending = { ...current.pending };
        for (const field of FIELDS) {
          if (!(field in sent.pending)) continue;
          if (sentIds[field]) {
            if (this.intentIds[field] !== sentIds[field]) continue;
            try { this.storage?.setItem(this.intentKey(field, 'ack'), sentIds[field]!); } catch { this.storageError = true; }
            delete pending[field];
          } else if (current.editId === sent.editId) delete pending[field];
        }
        this.record = { ...current, ...saved, ...pending, pending };
        this.status = Object.keys(pending).length ? 'pending' : 'synced';
        this.persist();
        if (this.status === 'synced') return;
      }
      this.status = 'pending';
      this.publish();
    } catch {
      if (!abort.signal.aborted) { this.status = 'error'; this.publish(); }
    }
  }
}
