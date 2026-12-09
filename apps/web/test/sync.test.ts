import { beforeEach, describe, expect, it } from 'vitest';
import { LocalStore } from '../src/lib/store';
import { resolveConflict, syncDocuments, type Fetcher } from '../src/lib/sync';
import { THEMES, themeContrastProblems } from '../src/lib/themes';

/** Kleiner Server-Ersatz mit derselben Versionslogik wie der echte Server. */
function fakeServer() {
  let docs = new Map<string, any>();
  let seq = 0;
  let stand = 'a';
  const fetcher: Fetcher = async (_url, init) => {
    const req = JSON.parse(String(init!.body));
    if ((req.stand !== undefined && req.stand !== stand) || req.cursor > seq) {
      return new Response(JSON.stringify({ accepted: [], conflicts: [], pull: [], cursor: req.cursor, stand, neuAufgesetzt: true }));
    }
    const accepted: any[] = [];
    const conflicts: any[] = [];
    for (const c of req.changes) {
      const cur = docs.get(c.id);
      if ((cur?.version ?? 0) !== c.baseVersion) {
        conflicts.push({ id: c.id, server: cur ?? null, reason: 'version' });
        continue;
      }
      const d = { id: c.id, type: c.type, system: c.system, parentId: c.parentId, version: (cur?.version ?? 0) + 1, data: c.data, deleted: c.deleted, updatedAt: c.changedAt, seq: ++seq };
      docs.set(c.id, d);
      accepted.push({ id: c.id, version: d.version });
    }
    const pull = [...docs.values()].filter((d) => d.seq > req.cursor).sort((a, b) => a.seq - b.seq);
    return new Response(JSON.stringify({ accepted, conflicts, pull, cursor: pull.at(-1)?.seq ?? req.cursor, stand }));
  };
  /** Sicherung: Kopie des aktuellen Stands. */
  const sichern = () => ({ docs: new Map([...docs].map(([k, v]) => [k, { ...v }])), seq });
  /** Sicherung zurückspielen: neuer Datenstand wie beim echten Server. */
  const zurueckspielen = (b: { docs: Map<string, any>; seq: number }) => {
    docs = new Map([...b.docs].map(([k, v]) => [k, { ...v }]));
    seq = b.seq;
    stand = stand + 'x';
  };
  return { get docs() { return docs; }, fetcher, sichern, zurueckspielen };
}

let n = 0;
const newStore = () => new LocalStore(`test-${n++}`);

describe('Offline-Abgleich', () => {
  let server: ReturnType<typeof fakeServer>;
  beforeEach(() => {
    server = fakeServer();
  });

  it('offline gespeicherte Änderungen werden beim Abgleich hochgeladen', async () => {
    const s = newStore();
    await s.saveDoc({ id: 'sz1', type: 'szene', system: 'dsa5', parentId: null, data: { titel: 'Rotfurt' }, deleted: false });
    expect(await s.pendingCount()).toBe(1);
    const r = await syncDocuments(s, server.fetcher);
    expect(r).toMatchObject({ sent: 1, accepted: 1 });
    expect(await s.pendingCount()).toBe(0);
    expect((await s.docs.get('sz1'))?.version).toBe(1);
  });

  it('zwei Geräte: zweite Änderung wird Konflikt, nichts geht verloren', async () => {
    const laptop = newStore();
    const tablet = newStore();
    await laptop.saveDoc({ id: 'sz1', type: 'szene', system: 'dsa5', parentId: null, data: { titel: 'A' }, deleted: false });
    await syncDocuments(laptop, server.fetcher);
    await syncDocuments(tablet, server.fetcher);
    // Beide ändern offline
    await laptop.saveDoc({ id: 'sz1', type: 'szene', system: 'dsa5', parentId: null, data: { titel: 'Laptop' }, deleted: false });
    await tablet.saveDoc({ id: 'sz1', type: 'szene', system: 'dsa5', parentId: null, data: { titel: 'Tablet' }, deleted: false });
    await syncDocuments(tablet, server.fetcher);
    const r = await syncDocuments(laptop, server.fetcher);
    expect(r.conflicts).toBe(1);
    const c = await laptop.conflicts.get('sz1');
    expect(c?.local.data.titel).toBe('Laptop');
    expect(c?.server?.data.titel).toBe('Tablet');
    // SL entscheidet sich für die eigene Fassung
    await resolveConflict(laptop, 'sz1', 'lokal');
    await syncDocuments(laptop, server.fetcher);
    expect(server.docs.get('sz1').data.titel).toBe('Laptop');
    expect(await laptop.conflicts.count()).toBe(0);
  });

  it('Änderung während des Abgleichs geht nicht verloren', async () => {
    const s = newStore();
    await s.saveDoc({ id: 'sz1', type: 'szene', system: 'dsa5', parentId: null, data: { titel: 'Neue Szene' }, deleted: false });
    // Server antwortet erst, nachdem lokal schon weitergetippt wurde.
    const langsam: Fetcher = async (url, init) => {
      await new Promise((r) => setTimeout(r, 5));
      const d = (await s.docs.get('sz1'))!;
      await s.saveDoc({ ...d, data: { titel: 'Das Lager' } });
      return server.fetcher(url, init);
    };
    await syncDocuments(s, langsam);
    const lokal = await s.docs.get('sz1');
    expect(lokal?.data).toEqual({ titel: 'Das Lager' });
    expect(lokal?.dirty).toBe(1);
    expect(lokal?.version).toBe(1);
    // Nächster Abgleich lädt die neuere Fassung ohne Konflikt hoch.
    const r = await syncDocuments(s, server.fetcher);
    expect(r).toMatchObject({ accepted: 1, conflicts: 0 });
    expect(server.docs.get('sz1').data).toEqual({ titel: 'Das Lager' });
    expect(await s.pendingCount()).toBe(0);
  });

  it('Konflikt: beide behalten legt die eigene Fassung als Kopie an', async () => {
    const laptop = newStore();
    const tablet = newStore();
    await laptop.saveDoc({ id: 'sz1', type: 'szene', system: 'dsa5', parentId: 'ab1', data: { titel: 'Lager' }, deleted: false });
    await syncDocuments(laptop, server.fetcher);
    await syncDocuments(tablet, server.fetcher);
    await laptop.saveDoc({ id: 'sz1', type: 'szene', system: 'dsa5', parentId: 'ab1', data: { titel: 'Lager Laptop' }, deleted: false });
    await tablet.saveDoc({ id: 'sz1', type: 'szene', system: 'dsa5', parentId: 'ab1', data: { titel: 'Lager Tablet' }, deleted: false });
    await syncDocuments(tablet, server.fetcher);
    await syncDocuments(laptop, server.fetcher);
    const neu = await resolveConflict(laptop, 'sz1', 'kopie');
    expect(neu).toMatch(/^szene:/);
    await syncDocuments(laptop, server.fetcher);
    expect(server.docs.get('sz1').data.titel).toBe('Lager Tablet');
    expect(server.docs.get(neu!).data.titel).toBe('Lager Laptop (Kopie)');
    expect(server.docs.get(neu!).parentId).toBe('ab1');
    expect(await laptop.pendingCount()).toBe(0);
    expect(await laptop.conflicts.count()).toBe(0);
  });

  it('Konflikt: Serverfassung übernehmen und eigene verwerfen', async () => {
    const a = newStore();
    const b = newStore();
    await a.saveDoc({ id: 'q1', type: 'quest', system: 'dsa5', parentId: null, data: { titel: 'Alt' }, deleted: false });
    await syncDocuments(a, server.fetcher);
    await syncDocuments(b, server.fetcher);
    await a.saveDoc({ id: 'q1', type: 'quest', system: 'dsa5', parentId: null, data: { titel: 'A' }, deleted: false });
    await b.saveDoc({ id: 'q1', type: 'quest', system: 'dsa5', parentId: null, data: { titel: 'B' }, deleted: false });
    await syncDocuments(b, server.fetcher);
    await syncDocuments(a, server.fetcher);
    await resolveConflict(a, 'q1', 'server');
    expect((await a.docs.get('q1'))?.data.titel).toBe('B');
    expect(await a.pendingCount()).toBe(0);
    const r = await syncDocuments(a, server.fetcher);
    expect(r.conflicts).toBe(0);
  });

  it('Serveränderungen kommen auf andere Geräte', async () => {
    const a = newStore();
    const b = newStore();
    await a.saveDoc({ id: 'n1', type: 'nsc', system: 'dsa5', parentId: null, data: { name: 'Bogdan' }, deleted: false });
    await syncDocuments(a, server.fetcher);
    await syncDocuments(b, server.fetcher);
    expect((await b.docs.get('n1'))?.data.name).toBe('Bogdan');
  });
});

describe('Themes', () => {
  it('alle mitgelieferten Themes erfüllen WCAG AA', () => {
    for (const th of THEMES) expect(themeContrastProblems(th), th.name).toEqual([]);
  });

});

describe('Sicherung zurückgespielt', () => {
  it('nach dem Zurückspielen einer Sicherung geht nichts verloren', async () => {
    const server = fakeServer();
    const a = newStore();
    const b = newStore();
    await a.saveDoc({ id: 'sz1', type: 'szene', system: 'dsa5', parentId: null, data: { titel: 'Alt' }, deleted: false });
    await syncDocuments(a, server.fetcher);
    await syncDocuments(b, server.fetcher);
    const sicherung = server.sichern();

    // Nach der Sicherung: Gerät A ändert und legt neu an, alles wird abgeglichen.
    const d = (await a.docs.get('sz1'))!;
    await a.saveDoc({ ...d, data: { titel: 'Neu' } });
    await a.saveDoc({ id: 'sz2', type: 'szene', system: 'dsa5', parentId: null, data: { titel: 'Später' }, deleted: false });
    await syncDocuments(a, server.fetcher);
    expect(await a.pendingCount()).toBe(0);

    server.zurueckspielen(sicherung);
    expect(server.docs.get('sz1').data.titel).toBe('Alt');
    expect(server.docs.has('sz2')).toBe(false);

    // A merkt den neuen Datenstand und lädt seine neueren Fassungen wieder hoch.
    await syncDocuments(a, server.fetcher);
    expect(server.docs.get('sz1').data.titel).toBe('Neu');
    expect(server.docs.get('sz2').data.titel).toBe('Später');
    expect(await a.pendingCount()).toBe(0);
    expect(await a.conflicts.count()).toBe(0);

    // B bekommt danach alles, obwohl sein Cursor vom alten Stand stammt.
    await syncDocuments(b, server.fetcher);
    expect((await b.docs.get('sz1'))!.data.titel).toBe('Neu');
    expect((await b.docs.get('sz2'))!.data.titel).toBe('Später');
  });
});
