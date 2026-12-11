import { store } from './store';

export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

export async function api<T>(url: string, init: { method?: string; body?: unknown; accountId?: string; signal?: AbortSignal } = {}): Promise<T> {
  // Login/me resolve the current session; other requests must belong to this UI's account.
  const expectedAccount = !['/api/auth/me', '/api/auth/login', '/api/setup'].includes(url) ? (init.accountId ?? store?.accountId) : undefined;
  const res = await fetch(url, {
    method: init.method ?? 'GET',
    credentials: 'same-origin',
    cache: url === '/api/auth/me' ? 'no-store' : undefined,
    headers: { ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(expectedAccount ? { 'x-wuerfelchronist-account': expectedAccount } : {}) },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    signal: init.signal,
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'fehler');
  return data as T;
}

export interface User {
  id: string;
  username: string;
  displayName: string;
  isAdmin: boolean;
  locale: 'de' | 'en';
}
