import { api, ApiError } from './api';
import { forgetUser } from './store';

const LOGOUT_KEY = 'wuerfelchronist.abgemeldet';
const LOGOUT_TIMEOUT = 10_000;

/** Remains until an explicit login; neither a cookie nor the offline cache may reopen it. */
export interface LocalLogout {
  id: string;
  accountId: string;
  pending: boolean;
  accountChanged?: boolean;
}

export function localLogout(): LocalLogout | null {
  const json = localStorage.getItem(LOGOUT_KEY);
  if (!json) return null;
  try {
    const value = JSON.parse(json) as LocalLogout;
    if (typeof value.id === 'string' && typeof value.accountId === 'string' && typeof value.pending === 'boolean') return value;
  } catch { /* A damaged logout marker must not reopen an old session. */ }
  return { id: '', accountId: '', pending: false };
}

export function clearLocalLogout(): void { localStorage.removeItem(LOGOUT_KEY); }

function save(record: LocalLogout): void { localStorage.setItem(LOGOUT_KEY, JSON.stringify(record)); }
function update(record: LocalLogout): void {
  // A newer explicit login or logout in another tab owns the marker now.
  if (localLogout()?.id === record.id) save(record);
}

const requests = new Map<string, Promise<void>>();
function revoke(record: LocalLogout): Promise<void> {
  const existing = requests.get(record.id);
  if (existing) return existing;
  const request = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LOGOUT_TIMEOUT);
    try {
      await api('/api/auth/logout', { method: 'POST', accountId: record.accountId, signal: controller.signal });
    } finally { clearTimeout(timer); }
  })();
  requests.set(record.id, request);
  void request.finally(() => requests.delete(record.id)).catch(() => undefined);
  return request;
}

const signOuts = new Map<string, Promise<LocalLogout>>();
export function signOut(accountId: string): Promise<LocalLogout> {
  const existing = signOuts.get(accountId);
  if (existing) return existing;
  const task = (async () => {
    const previous = localLogout();
    const record: LocalLogout = { id: crypto.randomUUID(), accountId, pending: true };
    // Persist the user's intent before a request can time out or the tab can close.
    save(record);
    try {
      if (navigator.onLine) {
        await revoke(record);
        record.pending = false;
      }
    } catch (error) {
      if (error instanceof ApiError) {
        if (localLogout()?.id === record.id) {
          if (previous) save(previous); else clearLocalLogout();
        }
        throw error;
      }
      // Offline/timeout: logout is local, with revocation queued for the next connection.
    }
    update(record);
    // The durable marker still prevents automatic login if IndexedDB is unavailable.
    await forgetUser(accountId).catch(() => undefined);
    return record;
  })();
  signOuts.set(accountId, task);
  void task.finally(() => signOuts.delete(accountId)).catch(() => undefined);
  return task;
}

/** Retry only the original account's logout; never revoke another tab's newer account. */
export async function settleLogout(): Promise<LocalLogout | null> {
  const record = localLogout();
  if (!record?.pending || !navigator.onLine) return record;
  try {
    await revoke(record);
    update({ ...record, pending: false });
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      update({ ...record, pending: false, accountChanged: true });
    }
    // A failed retry keeps automatic login blocked and may be attempted again.
  }
  return localLogout();
}

/** A new login would replace the cookie needed to revoke the pending old session. */
export async function beforeLogin(): Promise<void> {
  if ((await settleLogout())?.pending) throw new ApiError(503, 'abmeldung-ausstehend');
}
