import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { openDatabase } from '../src/db/database';
import { importOptolith, importSrd, readOptolith } from '../src/rules-import';

const db = openDatabase(':memory:');
const app = buildApp({ db });
let cookie = '';

async function req(method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown, c = cookie) {
  const r = await app.inject({ method, url, payload: payload as never, headers: c ? { cookie: c } : {} });
  return { status: r.statusCode, body: r.json() as any, headers: r.headers };
}

const admin = { username: 'galak', displayName: 'Galak', password: 'geheim-1234' };
let setup: Awaited<ReturnType<typeof req>>;
let login: Awaited<ReturnType<typeof req>>;

beforeAll(async () => {
  importSrd(db);
  importOptolith(db);
  expect((await req('GET', '/api/setup')).body.needsSetup).toBe(true);
  setup = await req('POST', '/api/setup', admin);
  login = await req('POST', '/api/auth/login', { username: admin.username, password: admin.password });
  cookie = String(login.headers['set-cookie']).split(';')[0]!;
}, 60_000); // Full bundled rule imports also run on small CI machines.

describe('Einrichtung und Anmeldung', () => {
  it('erstes Konto wird Admin, danach ist Einrichtung gesperrt', async () => {
    expect((await req('GET', '/api/setup', undefined, '')).body.needsSetup).toBe(false);
    expect(setup.body.user.isAdmin).toBe(true);
    expect((await req('POST', '/api/setup', { username: 'x', displayName: 'x', password: 'geheim-1234' }, '')).status).toBe(409);
  });
  it('ohne Anmeldung kein Zugriff', async () => {
    const me = await req('GET', '/api/auth/me', undefined, '');
    expect(me.status).toBe(401);
    expect(me.headers['cache-control']).toBe('no-store');
    expect((await req('GET', '/api/library?system=dnd2024', undefined, '')).status).toBe(401);
  });
  it('Anmeldung setzt ein HttpOnly-Cookie', async () => {
    expect(login.status).toBe(200);
    expect(String(login.headers['set-cookie'])).toMatch(/HttpOnly/);
    const me = await req('GET', '/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.username).toBe('galak');
    expect(me.headers['cache-control']).toBe('no-store');
  });
  it('sperrt nach 5 Fehlversuchen', async () => {
    for (let i = 0; i < 5; i++) {
      expect((await req('POST', '/api/auth/login', { username: 'galak2', password: 'falsch' }, '')).status).toBe(401);
    }
    expect((await req('POST', '/api/auth/login', { username: 'galak2', password: 'falsch' }, '')).status).toBe(429);
  });
});

describe('Bibliothek', () => {
  it('findet SRD-Monster per Präfixsuche', async () => {
    const r = await req('GET', '/api/library?system=dnd2024&kind=kreatur&q=gobl');
    expect(r.body.hits.map((h: any) => h.name)).toContain('Goblin Warrior');
  });
  it('liefert Eintrag mit Regelprüfung', async () => {
    const r = await req('GET', '/api/library/dnd2024:srd:monster:aboleth');
    expect(r.body.entry.name).toBe('Aboleth');
  });
  it('Werteblock-Vorschau meldet fehlende Werte auf Deutsch', async () => {
    const r = await req('POST', '/api/library/parse', { system: 'dsa5', text: 'Ilka\nLeP 22 AsP 34\nSichel: AT 14 TP 1W6+3' });
    expect(r.body.preview.name).toBe('Ilka');
    expect(r.body.check.messages.join(' ')).toMatch(/INI fehlt/);
  });
  it('trennt eigene NSCs von Kreaturen und findet sie über alle DSA-Kategorien', async () => {
    const parsed = await req('POST', '/api/library/parse', { system: 'dsa5', text: 'Mara Fährfrau\nLeP 22 INI 12' });
    const id = 'dsa5:eigen:mara';
    const saved = await req('PUT', '/api/library/' + id, { ...parsed.body.preview, id, kind: 'nsc' });
    expect(saved.status).toBe(200);
    for (const filter of ['', '&kind=nsc']) {
      const result = await req('GET', '/api/library?system=dsa5&q=Mara%20Fährfrau' + filter);
      expect(result.body.hits[0]).toMatchObject({ kind: 'nsc', id });
    }
    const creatures = await req('GET', '/api/library?system=dsa5&kind=kreatur&q=Mara%20Fährfrau');
    expect(creatures.body.total).toBe(0);
  });
  it('DSA5-Regeldaten aus Optolith: Suche auf Deutsch und Englisch', async () => {
    const de = await req('GET', '/api/library?system=dsa5&kind=zauber&q=adlerauge');
    expect(de.body.hits[0].id).toBe('dsa5:optolith:SPELL_1');
    const en = await req('GET', '/api/library?system=dsa5&kind=zauber&q=eagle');
    expect(en.body.hits.map((h: { id: string }) => h.id)).toContain('dsa5:optolith:SPELL_1');
    const rs = await req('GET', '/api/rulesets');
    expect(JSON.stringify(rs.body)).toMatch(/optolith-1\.5\.2/);
  });
  it('Werteblock: unbekannte Zauber und SF werden gemeldet, bekannte nicht', async () => {
    const r = await req('POST', '/api/library/parse', {
      system: 'dsa5',
      text: 'Testhexe\nLeP 22 AsP 34\nZauber: Horriphobus 10, Quatschzauber 5\nSonderfertigkeiten: Wuchtschlag II, Fantasie-SF',
    });
    const msgs = r.body.check.messages.join(' | ');
    expect(msgs).toMatch(/Quatschzauber/);
    expect(msgs).toMatch(/Fantasie-SF/);
    expect(msgs).not.toMatch(/Horriphobus/);
    expect(msgs).not.toMatch(/Wuchtschlag/);
  });
  it('verwendet die geladenen Regeldaten wieder, ohne die Quelldaten zu verändern', () => {
    const data = readOptolith();
    expect(readOptolith()).toBe(data);
    expect(data.Equipment!.univ.some(row => row.special && Object.hasOwn(row.special, 'kampftechnik'))).toBe(false);
  });
  it('Optolith-Held wird umgewandelt und geprüft', async () => {
    const raw = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../packages/shared/test/fixtures/optolith-held-test.json'), 'utf8'));
    const r = await req('POST', '/api/heroes/optolith', raw);
    expect(r.status).toBe(200);
    expect(r.body.held.kultur).toBe('Thorwaler');
    expect(r.body.held.abgeleitet.lep).toBe(33);
    expect((await req('POST', '/api/heroes/optolith', { foo: 1 })).status).toBe(400);
  });
  it('Regeldaten sind schreibgeschützt', async () => {
    const r = await req('PUT', '/api/library/dnd2024:srd:monster:aboleth', { system: 'dnd2024', kind: 'kreatur', name: 'X', origin: 'manuell', data: {} });
    expect(r.status).toBe(409);
  });
  it('speichert eigene Einträge mit SL-Entscheid', async () => {
    const id = 'dsa5:eigen:ilka';
    const parse = await req('POST', '/api/library/parse', { system: 'dsa5', text: 'Ilka\nLeP 22 AsP 34\nSichel: AT 14 TP 1W6+3' });
    const entry = { ...parse.body.preview, id, rulings: [{ ruleId: 'dsa5.kreatur.pflichtwerte', targetId: id, reason: 'Werte laut Abenteuer', author: 'galak', decidedAt: '2026-12-08' }] };
    const r = await req('PUT', `/api/library/${encodeURIComponent(id)}`, entry);
    expect(r.status).toBe(200);
    const s = await req('GET', '/api/library?system=dsa5&q=ilka');
    expect(s.body.total).toBe(1);
  });
  it('weist strukturell ungültige Kreaturen ab und persistiert Schema-Standardwerte gültiger Einträge', async () => {
    const id = 'dnd2024:eigen:minimal';
    const entry = { system: 'dnd2024', kind: 'kreatur', name: 'Minimal', origin: 'manuell', data: {} };
    expect((await req('PUT', `/api/library/${id}`, entry)).status).toBe(400);
    expect(db.prepare('SELECT id FROM library WHERE id=?').get(id)).toBeUndefined();
    const data = { ac: 15, hp: 10, cr: 1, xp: 200, proficiencyBonus: 2, abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, eigeneNotiz: 'Behalten' };
    const saved = await req('PUT', `/api/library/${id}`, { ...entry, data });
    expect(saved.status).toBe(200);
    expect(saved.body.entry.data).toMatchObject({ ...data, speed: {}, traits: [], actions: [] });
    expect(saved.body.check.ok).toBe(true);
    expect((await req('GET', `/api/library/${id}`)).body.entry).toEqual(saved.body.entry);
    expect((await req('PUT', `/api/library/${id}`, { ...entry, data: { ...data, abilities: [] } })).status).toBe(400);
    expect((await req('GET', `/api/library/${id}`)).body.entry).toEqual(saved.body.entry);
    expect((await req('PUT', '/api/library/dsa5:eigen:invalid', { ...entry, system: 'dsa5' })).status).toBe(400);
    const forged = await req('PUT', '/api/library/dnd2024:fake-rules', { ...entry, origin: 'regeldaten', data });
    expect(forged.status).toBe(403);
    expect(db.prepare('SELECT id FROM library WHERE id=?').get('dnd2024:fake-rules')).toBeUndefined();
  });
});

describe('Abgleich', () => {
  const base = { type: 'szene', system: 'dsa5', parentId: null, deleted: false, changedAt: '2026-12-08T20:00:00Z' };
  it('übernimmt neue Dokumente und liefert sie beim Pull', async () => {
    const r = await req('POST', '/api/sync', { deviceId: 'laptop', cursor: 0, changes: [{ ...base, id: 's1', baseVersion: 0, data: { titel: 'Rotfurt' } }] });
    expect(r.body.accepted).toEqual([{ id: 's1', version: 1 }]);
    expect(r.body.pull[0].data.titel).toBe('Rotfurt');
  });
  it('meldet Konflikt bei veralteter Version und überschreibt nichts', async () => {
    await req('POST', '/api/sync', { deviceId: 'tablet', cursor: 0, changes: [{ ...base, id: 's1', baseVersion: 1, data: { titel: 'Rotfurt (Tablet)' } }] });
    const r = await req('POST', '/api/sync', { deviceId: 'laptop', cursor: 0, changes: [{ ...base, id: 's1', baseVersion: 1, data: { titel: 'Rotfurt (Laptop)' } }] });
    expect(r.body.accepted).toEqual([]);
    expect(r.body.conflicts[0]).toMatchObject({ id: 's1', reason: 'version' });
    expect(r.body.conflicts[0].server.data.titel).toBe('Rotfurt (Tablet)');
  });
  it('andere SL sehen fremde Abenteuer nicht', async () => {
    await req('POST', '/api/users', { username: 'zweiter', displayName: 'Zweiter SL', password: 'geheim-5678' });
    const login = await req('POST', '/api/auth/login', { username: 'zweiter', password: 'geheim-5678' }, '');
    const c2 = String(login.headers['set-cookie']).split(';')[0]!;
    const r = await req('POST', '/api/sync', { deviceId: 'x', cursor: 0, changes: [{ ...base, id: 's1', baseVersion: 2, data: {} }] }, c2);
    expect(r.body.pull).toEqual([]);
    expect(r.body.conflicts[0].reason).toBe('fremd');
  });
});

describe('Offline-Abgleich der Bibliothek', () => {
  it('liefert Einträge seitenweise ab Cursor', async () => {
    const a = await req('GET', '/api/library-changes?since=0&limit=100');
    expect(a.body.entries).toHaveLength(100);
    expect(a.body.more).toBe(true);
    const b = await req('GET', `/api/library-changes?since=${a.body.cursor}&limit=100`);
    expect(b.body.entries[0].id).not.toBe(a.body.entries[0].id);
  });
});

describe('Modelle für die Transkription', () => {
  it('liefert Dateien aus dem Modellordner, fehlende mit 404', async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const dir = mkdtempSync(resolve(tmpdir(), 'wuerfelchronist-modelle-'));
    mkdirSync(resolve(dir, 'onnx-community/whisper-base'), { recursive: true });
    writeFileSync(resolve(dir, 'onnx-community/whisper-base/config.json'), '{"model_type":"whisper"}');
    const m = buildApp({ db: openDatabase(':memory:'), modelleDir: dir });
    const ok = await m.inject({ method: 'GET', url: '/modelle/onnx-community/whisper-base/config.json' });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ model_type: 'whisper' });
    const fehlt = await m.inject({ method: 'GET', url: '/modelle/onnx-community/whisper-base/tokenizer.json' });
    expect(fehlt.statusCode).toBe(404);
    await m.close();
  });
});

describe('D&D-Beyond-Import', () => {
  const bobby = readFileSync(resolve(import.meta.dirname, '../../../packages/shared/test/fixtures/dndbeyond-bobby.json'), 'utf8');
  const mitFetch = (f: typeof fetch) => buildApp({ db: openDatabase(':memory:'), fetcher: f });
  const anmeldenBei = async (a: ReturnType<typeof buildApp>) => {
    await a.inject({ method: 'POST', url: '/api/setup', payload: { username: 'sl', displayName: 'SL', password: 'geheim-1234' } });
    const r = await a.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'sl', password: 'geheim-1234' } });
    return String(r.headers['set-cookie']).split(';')[0]!;
  };
  it('holt den Charakter über den Link und wandelt ihn um', async () => {
    let url = '';
    const a = mitFetch((async (u: string) => { url = u; return new Response(bobby, { status: 200 }); }) as typeof fetch);
    const c = await anmeldenBei(a);
    const r = await a.inject({ method: 'POST', url: '/api/heroes/dndbeyond', payload: { link: 'https://www.dndbeyond.com/characters/174490214' }, headers: { cookie: c } });
    expect(r.statusCode).toBe(200);
    expect(url).toBe('https://character-service.dndbeyond.com/character/v5/character/174490214');
    expect(r.json().held.name).toBe('Bobby');
  });
  it('meldet private Charaktere, ungültige Links und Ausfälle verständlich', async () => {
    const privat = mitFetch((async () => new Response('{"success":false}', { status: 403 })) as typeof fetch);
    const c1 = await anmeldenBei(privat);
    expect((await privat.inject({ method: 'POST', url: '/api/heroes/dndbeyond', payload: { link: '174490214' }, headers: { cookie: c1 } })).json().error).toBe('nicht-oeffentlich');
    expect((await privat.inject({ method: 'POST', url: '/api/heroes/dndbeyond', payload: { link: 'Bobby' }, headers: { cookie: c1 } })).json().error).toBe('ungueltiger-link');
    const weg = mitFetch((async () => { throw new Error('offline'); }) as typeof fetch);
    const c2 = await anmeldenBei(weg);
    expect((await weg.inject({ method: 'POST', url: '/api/heroes/dndbeyond', payload: { link: '174490214' }, headers: { cookie: c2 } })).json().error).toBe('nicht-erreichbar');
  });
});
