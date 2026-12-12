import { waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AppearanceState } from '@wuerfelchronist/shared';
import { ApiError } from '../src/lib/api';
import { ACTIVE_APPEARANCE, AppearanceController, appearanceKey } from '../src/lib/appearance-state';
import { applyTheme, normaliseThemeId, THEMES, themeContrastProblems, themeFor } from '../src/lib/themes';

const light: AppearanceState = { themeId: 'aventurien', allowAdventureTheme: false, revision: 0 };
const controllers: AppearanceController[] = [];
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
};
function server(initial: AppearanceState = light) {
  let state = { ...initial };
  const requests: { accountId: string; method: string; body?: AppearanceState }[] = [];
  const request = async (_url: string, init: { accountId: string; method?: string; body?: unknown }) => {
    requests.push({ accountId: init.accountId, method: init.method ?? 'GET', body: init.body as AppearanceState | undefined });
    if (init.method === 'PUT') {
      const next = init.body as AppearanceState;
      if (next.revision !== state.revision) throw new ApiError(409, 'darstellung-geaendert');
      state = { ...next, revision: state.revision + 1 };
    }
    return { ...state };
  };
  return { request, requests, get state() { return state; }, set state(value: AppearanceState) { state = value; } };
}
function create(accountId: string, options: ConstructorParameters<typeof AppearanceController>[1]) {
  const controller = new AppearanceController(accountId, options);
  controllers.push(controller);
  return controller;
}
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
afterEach(() => { controllers.splice(0).forEach((controller) => controller.stop()); });

describe('Darstellung: lokale Absicht und Kontoabgleich', () => {
  it('ignoriert verspätete Anfangsdaten, wenn inzwischen ein anderes Theme gewählt wurde', async () => {
    const api = server();
    const first = deferred<AppearanceState>();
    let reads = 0;
    const controller = create('one', { request: (url, init) => !init.method && ++reads === 1 ? first.promise : api.request(url, init) });
    controller.start();
    controller.set({ themeId: 'duester' });
    expect(controller.getSnapshot().themeId).toBe('duester');
    first.resolve(light);
    await controller.sync();
    expect(controller.getSnapshot()).toMatchObject({ themeId: 'duester', appearanceStatus: 'synced' });
    expect(api.state.themeId).toBe('duester');
  });

  it('serialisiert schnelle Änderungen und lässt eine alte Bestätigung keine neuere Auswahl löschen', async () => {
    const api = server();
    const first = deferred<AppearanceState>();
    let writes = 0;
    let firstBody: AppearanceState | undefined;
    const controller = create('one', { request: (url, init) => {
      if (init.method === 'PUT' && ++writes === 1) { firstBody = init.body as AppearanceState; return first.promise; }
      return api.request(url, init);
    } });
    controller.start();
    await controller.sync();
    controller.set({ themeId: 'duester' });
    await waitFor(() => expect(firstBody).toBeDefined());
    controller.set({ themeId: 'aventurien' });
    controller.set({ allowAdventureTheme: true });
    api.state = { ...firstBody!, revision: 1 };
    first.resolve(api.state);
    await controller.sync();
    expect(api.state).toMatchObject({ themeId: 'aventurien', allowAdventureTheme: true, revision: 2 });
    expect(controller.getSnapshot()).toMatchObject({ ...api.state, appearanceStatus: 'synced' });
    expect(writes).toBe(2);
  });

  it('führt bei einem Gerätekonflikt nur lokal geänderte Felder mit dem neuen Kontostand zusammen', async () => {
    const api = server();
    let conflict = true;
    const controller = create('one', { request: (url, init) => {
      if (init.method === 'PUT' && conflict) {
        conflict = false;
        api.state = { ...light, allowAdventureTheme: true, revision: 1 };
      }
      return api.request(url, init);
    } });
    controller.start();
    await controller.sync();
    controller.set({ themeId: 'duester' });
    await controller.sync();
    expect(api.state).toEqual({ themeId: 'duester', allowAdventureTheme: true, revision: 2 });
  });

  it('behält Offline-Änderungen über einen Neustart und gleicht sie später ab', async () => {
    const api = server();
    const offline = create('one', { request: api.request, online: () => false });
    offline.start();
    offline.set({ themeId: 'duester', allowAdventureTheme: true });
    offline.stop();
    expect(api.requests).toHaveLength(0);
    const reloaded = create('one', { request: api.request });
    expect(reloaded.getSnapshot()).toMatchObject({ themeId: 'duester', allowAdventureTheme: true });
    reloaded.start();
    await reloaded.sync();
    expect(api.state).toMatchObject({ themeId: 'duester', allowAdventureTheme: true });
    expect(JSON.parse(localStorage.getItem(appearanceKey('one'))!).pending).toEqual({});
  });

  it('vermischt Konten und deren ausstehende Änderungen nicht', async () => {
    const oneApi = server();
    const twoApi = server();
    const one = create('one', { request: oneApi.request, online: () => false });
    one.set({ themeId: 'duester', allowAdventureTheme: true });
    const two = create('two', { request: twoApi.request });
    expect(two.getSnapshot()).toMatchObject(light);
    two.start();
    await two.sync();
    expect(twoApi.requests.every((request) => request.accountId === 'two')).toBe(true);
    expect(one.getSnapshot()).toMatchObject({ themeId: 'duester', allowAdventureTheme: true });
  });

  it('übernimmt das alte browserweite Theme nur einmal und nicht über bestehende Kontopräferenzen', async () => {
    localStorage.setItem('wuerfelchronist.theme', 'finsterwald');
    const api = server();
    const one = create('one', { request: api.request });
    expect(one.getSnapshot().themeId).toBe('duester');
    one.start();
    await one.sync();
    expect(api.state.themeId).toBe('duester');
    expect(create('two', { request: server().request }).getSnapshot().themeId).toBe('aventurien');
    localStorage.clear();
    localStorage.setItem('wuerfelchronist.theme', 'finsterwald');
    const existing = create('existing', { request: server({ ...light, revision: 3 }).request });
    existing.start();
    await existing.sync();
    expect(existing.getSnapshot().themeId).toBe('aventurien');
  });

  it('liest fremde Tab-Änderungen vor dem eigenen Schreiben und behält beide geänderten Felder', async () => {
    const api = server();
    let online = false;
    const first = create('one', { request: api.request, online: () => online });
    const second = create('one', { request: api.request, online: () => online });
    first.start(); second.start();
    first.set({ themeId: 'duester' });
    second.set({ allowAdventureTheme: true });
    first.receiveStorage();
    expect(first.getSnapshot()).toMatchObject({ themeId: 'duester', allowAdventureTheme: true });
    online = true;
    await Promise.all([first.sync(), second.sync()]);
    first.receiveStorage(); second.receiveStorage();
    expect(api.state).toMatchObject({ themeId: 'duester', allowAdventureTheme: true });
    expect(first.getSnapshot()).toEqual(second.getSnapshot());
    expect(first.getSnapshot().appearanceStatus).toBe('synced');
  });

  it('verliert bei tatsächlich ineinander verschachtelten Cache-Schreibvorgängen keinen Feldwunsch', async () => {
    const values = new Map<string, string>();
    let interleave: (() => void) | null = null;
    const storage: Storage = {
      get length() { return values.size; }, key: (index) => [...values.keys()][index] ?? null,
      getItem: (key) => values.get(key) ?? null, removeItem: (key) => { values.delete(key); }, clear: () => values.clear(),
      setItem: (key, value) => {
        if (key === appearanceKey('one') && interleave) { const next = interleave; interleave = null; next(); }
        values.set(key, value);
      },
    };
    const api = server();
    let online = false;
    const one = create('one', { storage, request: api.request, online: () => online });
    const two = create('one', { storage, request: api.request, online: () => online });
    one.start(); two.start();
    // Both tabs read the old cache before either cache write finishes. The later
    // full snapshot is stale for the other field, just like separate browser processes.
    interleave = () => two.set({ allowAdventureTheme: true });
    one.set({ themeId: 'duester' });
    online = true;
    await Promise.all([one.sync(), two.sync()]);
    one.receiveStorage(); two.receiveStorage();
    expect(api.state).toMatchObject({ themeId: 'duester', allowAdventureTheme: true });
    expect(one.getSnapshot()).toEqual(two.getSnapshot());
  });

  it('lässt die verspätete Bestätigung eines Tabs keine neuere Auswahl des anderen Tabs zurücksetzen', async () => {
    const api = server();
    const acknowledgement = deferred<AppearanceState>();
    let oldSave: AppearanceState | undefined;
    const one = create('one', { request: async (url, init) => {
      const saved = await api.request(url, init);
      if (init.method === 'PUT' && !oldSave) { oldSave = saved; return acknowledgement.promise; }
      return saved;
    } });
    one.start(); await one.sync();
    one.set({ themeId: 'duester' });
    await waitFor(() => expect(oldSave).toBeDefined());
    const two = create('one', { request: api.request });
    two.set({ themeId: 'aventurien' });
    two.start(); await two.sync();
    acknowledgement.resolve(oldSave!);
    await one.sync();
    expect(api.state.themeId).toBe('aventurien');
    expect(one.getSnapshot()).toMatchObject({ themeId: 'aventurien', appearanceStatus: 'synced' });
  });

  it('schreibt nach Kontowechsel keine verspätete Antwort mehr in den Cache', async () => {
    const first = deferred<AppearanceState>();
    const controller = create('one', { request: () => first.promise });
    controller.start();
    const running = controller.sync();
    controller.stop();
    const cached = localStorage.getItem(appearanceKey('one'));
    first.resolve({ themeId: 'duester', allowAdventureTheme: true, revision: 8 });
    await running;
    expect(localStorage.getItem(appearanceKey('one'))).toBe(cached);
    expect(controller.getSnapshot()).toMatchObject(light);
  });

  it('bleibt bei gesperrtem Speicher bedienbar und verliert die neue Auswahl nicht an alte Daten', async () => {
    const api = server();
    const controller = create('one', { request: api.request, storage: null });
    controller.set({ themeId: 'duester' });
    expect(controller.getSnapshot().appearanceStorageError).toBe(true);
    controller.start();
    await controller.sync();
    expect(api.state.themeId).toBe('duester');
    expect(controller.getSnapshot()).toMatchObject({ themeId: 'duester', appearanceStorageError: true, appearanceStatus: 'synced' });
  });

  it('begrenzt Konfliktwiederholungen, behält die Auswahl und kann später erneut abgleichen', async () => {
    const api = server();
    let conflict = true;
    let writes = 0;
    const controller = create('one', { request: (url, init) => {
      if (init.method === 'PUT') { writes++; if (conflict) return Promise.reject(new ApiError(409, 'darstellung-geaendert')); }
      return api.request(url, init);
    } });
    controller.start(); await controller.sync();
    controller.set({ themeId: 'duester' }); await controller.sync();
    expect(writes).toBe(5);
    expect(controller.getSnapshot()).toMatchObject({ themeId: 'duester', appearanceStatus: 'pending' });
    conflict = false;
    await controller.sync();
    expect(controller.getSnapshot().appearanceStatus).toBe('synced');
  });

  it('erlaubt einen niedrigeren Serverstand nach Wiederherstellung einer Datensicherung', async () => {
    const api = server({ themeId: 'duester', allowAdventureTheme: true, revision: 10 });
    const controller = create('one', { request: api.request });
    controller.start(); await controller.sync();
    api.state = { ...light };
    await controller.sync();
    expect(controller.getSnapshot()).toMatchObject(light);
  });

  it('bricht bei ungültigem Cache oder ungültiger Serverantwort nicht die Anwendung ab', async () => {
    localStorage.setItem(appearanceKey('one'), '{');
    const controller = create('one', { request: async () => ({ themeId: 'wrong' }) });
    controller.set({ themeId: 'duester' });
    controller.start(); await controller.sync();
    expect(controller.getSnapshot()).toMatchObject({ themeId: 'duester', appearanceStatus: 'error' });
  });
});

describe('Zwei kontrastreiche Themes und Initialisierung vor React', () => {
  it('liefert zwei lesbare Darstellungen und ordnet alte Abenteuerfarben ohne Datenänderung zu', () => {
    expect(THEMES.map((theme) => theme.id)).toEqual(['aventurien', 'duester']);
    THEMES.forEach((theme) => expect(themeContrastProblems(theme)).toEqual([]));
    expect(normaliseThemeId('finsterwald')).toBe('duester');
    expect(normaliseThemeId('kueste')).toBe('aventurien');
    applyTheme(themeFor('finsterwald'));
    expect(document.documentElement.dataset.theme).toBe('duester');
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('setzt das zuletzt angezeigte Theme synchron vor dem Laden der Anwendung', () => {
    const script = readFileSync('public/theme-init.js', 'utf8');
    const document = { documentElement: { dataset: {} as Record<string, string>, style: {} as Record<string, string> } };
    localStorage.setItem(appearanceKey('one'), JSON.stringify({ themeId: 'aventurien', allowAdventureTheme: true }));
    localStorage.setItem(ACTIVE_APPEARANCE, JSON.stringify({ accountId: 'one', themeId: 'duester', route: 'https://table.test/#/abenteuer/a/logbuch', source: 'override' }));
    runInNewContext(script, { localStorage, document, location: { href: 'https://table.test/#/abenteuer/a/logbuch' } });
    expect(document.documentElement.dataset.theme).toBe('duester');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    runInNewContext(script, { get localStorage() { throw new Error('blocked'); }, document, location: { href: 'https://table.test/' } });
    expect(document.documentElement.dataset.theme).toBe('aventurien');
  });

  it('verwendet beim Refresh den aktuellen Kontowunsch und die Abenteuerfarbe dieses Tabs', () => {
    const script = readFileSync('public/theme-init.js', 'utf8');
    const document = { documentElement: { dataset: {} as Record<string, string>, style: {} as Record<string, string> } };
    const route = 'https://table.test/#/abenteuer/a/logbuch';
    localStorage.setItem(appearanceKey('one'), JSON.stringify({ themeId: 'aventurien', allowAdventureTheme: true }));
    sessionStorage.setItem(ACTIVE_APPEARANCE, JSON.stringify({ accountId: 'one', themeId: 'duester', route, source: 'override' }));
    localStorage.setItem(ACTIVE_APPEARANCE, JSON.stringify({ accountId: 'one', themeId: 'aventurien', route: 'https://table.test/#/abenteuer/b/logbuch', source: 'override' }));
    runInNewContext(script, { localStorage, sessionStorage, document, location: { href: route } });
    expect(document.documentElement.dataset.theme).toBe('duester');
    // An explicit choice survives account preference changes, but pre-upgrade automatic colors do not.
    localStorage.setItem(appearanceKey('one'), JSON.stringify({ themeId: 'aventurien', allowAdventureTheme: false }));
    runInNewContext(script, { localStorage, sessionStorage, document, location: { href: route } });
    expect(document.documentElement.dataset.theme).toBe('duester');
    sessionStorage.setItem(ACTIVE_APPEARANCE, JSON.stringify({ accountId: 'one', themeId: 'duester', route, source: 'adventure' }));
    runInNewContext(script, { localStorage, sessionStorage, document, location: { href: route } });
    expect(document.documentElement.dataset.theme).toBe('aventurien');
  });
});
