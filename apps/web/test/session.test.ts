import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const forgetUser = vi.hoisted(() => vi.fn(async (_id: string) => undefined));
vi.mock('../src/lib/store', () => ({ store: { accountId: 'alice' }, forgetUser }));
import { ApiError } from '../src/lib/api';
import { beforeLogin, clearLocalLogout, localLogout, settleLogout, signOut } from '../src/lib/session';

const response = (status = 200, error?: string) => new Response(JSON.stringify(error ? { error } : { ok: true }), { status, headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  localStorage.clear();
  forgetUser.mockClear();
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('Dauerhafte und kontogebundene Abmeldung', () => {
  it('bestätigt die Serversitzung und verhindert automatisches Wiederanmelden bis zum nächsten bewussten Login', async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => response());
    vi.stubGlobal('fetch', fetcher);
    const result = await signOut('alice');
    expect(result.pending).toBe(false);
    expect(localLogout()).toEqual(result);
    expect(forgetUser).toHaveBeenCalledWith('alice');
    expect(fetcher.mock.calls[0]?.[0]).toBe('/api/auth/logout');
    const options = fetcher.mock.calls[0]?.[1] as RequestInit;
    expect(options.headers).toMatchObject({ 'x-wuerfelchronist-account': 'alice' });
    clearLocalLogout();
    expect(localLogout()).toBeNull();
  });

  it('meldet offline lokal ab und widerruft beim Wiederverbinden ausschließlich die ursprüngliche Sitzung', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const fetcher = vi.fn(async () => response());
    vi.stubGlobal('fetch', fetcher);
    const result = await signOut('alice');
    expect(result.pending).toBe(true);
    expect(fetcher).not.toHaveBeenCalled();
    expect(forgetUser).toHaveBeenCalledWith('alice');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    expect((await settleLogout())?.pending).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(localLogout()?.accountId).toBe('alice');
  });

  it('behält nach Netzwerkfehlern den Marker und lässt den alten Cookie nicht durch einen neuen Login überschreiben', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network failed'); }));
    await signOut('alice');
    expect(localLogout()?.pending).toBe(true);
    await expect(beforeLogin()).rejects.toMatchObject({ code: 'abmeldung-ausstehend' });
    expect(localLogout()?.pending).toBe(true);
  });

  it.each([[500, 'serverfehler'], [409, 'konto-gewechselt']])('meldet HTTP %i nicht als erfolgreichen Logout', async (status, error) => {
    vi.stubGlobal('fetch', vi.fn(async () => response(Number(status), String(error))));
    await expect(signOut('alice')).rejects.toBeInstanceOf(ApiError);
    expect(localLogout()).toBeNull();
    expect(forgetUser).not.toHaveBeenCalled();
  });

  it('überschreibt bei einem Kontowechsel im anderen Tab keine neue Sitzung', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await signOut('alice');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const fetcher = vi.fn(async () => response(409, 'konto-gewechselt'));
    vi.stubGlobal('fetch', fetcher);
    expect(await settleLogout()).toMatchObject({ accountId: 'alice', pending: false, accountChanged: true });
    await beforeLogin();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('bündelt doppelte Klicks zu genau einem Request', async () => {
    let finish!: (value: Response) => void;
    const fetcher = vi.fn(() => new Promise<Response>((resolve) => { finish = resolve; }));
    vi.stubGlobal('fetch', fetcher);
    const first = signOut('alice');
    const second = signOut('alice');
    expect(first).toBe(second);
    expect(fetcher).toHaveBeenCalledTimes(1);
    finish(response());
    await first;
    expect(forgetUser).toHaveBeenCalledTimes(1);
  });

  it('bricht einen hängenden Request nach zehn Sekunden ab und merkt den offenen Serverlogout', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
      signal = init.signal ?? undefined;
      signal!.addEventListener('abort', () => reject(new DOMException('timeout', 'AbortError')), { once: true });
    })));
    const pending = signOut('alice');
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await pending).pending).toBe(true);
    expect(signal?.aborted).toBe(true);
  });

  it('stellt nach einem bewussten neuen Login keinen veralteten Abmeldemarker wieder her', async () => {
    let finish!: (value: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { finish = resolve; })));
    const pending = signOut('alice');
    clearLocalLogout();
    finish(response());
    await pending;
    expect(localLogout()).toBeNull();
  });
});
