import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { AppearanceState, checkAll, dnd2024, dsa5, normalizeLibraryEntry, pruefeGlobalMuster, SYNC_MAX_BYTES, SystemId, t, type LibraryEntry, type CheckResult, type Locale } from '@wuerfelchronist/shared';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { changePassword, countUsers, createFirstUser, createUser, listUsers, login, logout, setPassword, userForSession, type User } from './auth';
import { sicherungAnlegen, sicherungenAuflisten } from './backup';
import { datenstand, type DB } from './db/database';
import { getEntry, listRulesets, searchLibrary, upsertEntry } from './library';
import { dsa5Regeldaten, readOptolith } from './rules-import';
import { sync, SyncRequest } from './sync';
import { globaleMuster, musterEinreichen, musterEntscheiden, musterVerwaltung } from './wuerfelmuster';
import { readAppearance, writeAppearance } from './appearance';

export interface AppOptions {
  db: DB;
  /** Ordner mit den Optolith-Daten (Standard: data/dsa5/optolith-1.5.2). */
  optolithDir?: string;
  /** Ordner mit der gebauten Oberfläche (apps/web/dist). */
  webRoot?: string;
  /** Cookies nur über HTTPS (Produktion). */
  secureCookies?: boolean;
  /** Für Tests: Ersatz für fetch beim D&D-Beyond-Abruf. */
  fetcher?: typeof fetch;
  /** Ordner mit öffentlichen Modellartefakten für Browser-Inferenz (WUERFELCHRONIST_DATA_DIR/modelle). */
  modelleDir?: string;
  /** Ordner für die Datensicherungen (WUERFELCHRONIST_DATA_DIR/sicherungen). */
  sicherungDir?: string;
  /** Hinter einem Reverse-Proxy (Nginx oder Caddy): X-Forwarded-* vertrauen. */
  trustProxy?: boolean;
  allowWebSetup?: boolean;
}

/**
 * Inhaltsrichtlinie: alles kommt vom eigenen Server. WebAssembly für die lokale
 * Transkription braucht 'wasm-unsafe-eval'; Inline-Styles nutzt React für einzelne Werte.
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  "connect-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const COOKIE = 'wuerfelchronist_session';

declare module 'fastify' {
  interface FastifyRequest {
    user: User | null;
  }
}

/** Prüft einen Bibliothekseintrag mit den Regeln seines Systems und übersetzt die Meldungen. */
export function checkEntry(entry: LibraryEntry, locale: Locale, regeldaten: dsa5.Dsa5Regeldaten | null = null): CheckResult & { messages: string[] } {
  let result: CheckResult;
  if (entry.system === 'dnd2024' && entry.kind === 'kreatur') {
    const parsed = dnd2024.DndMonster.safeParse(entry.data);
    result = parsed.success
      ? checkAll(parsed.data, entry.id, dnd2024.dndMonsterRules, { data: undefined }, entry.rulings)
      : { issues: [], open: [], ok: false };
  } else if (entry.system === 'dsa5' && (entry.kind === 'kreatur' || entry.kind === 'nsc')) {
    const parsed = dsa5.Dsa5Kreatur.safeParse(entry.data);
    result = parsed.success
      ? checkAll(parsed.data, entry.id, dsa5.dsa5KreaturRules, { data: regeldaten }, entry.rulings)
      : { issues: [], open: [], ok: false };
  } else {
    result = { issues: [], open: [], ok: true };
  }
  return { ...result, messages: result.issues.map((i) => t(locale, i.messageKey, i.params)) };
}

export function buildApp(opts: AppOptions) {
  const { db } = opts;
  let regeldaten: dsa5.Dsa5Regeldaten | null = null;
  /** DSA5-Namen für die Prüfung; einmal geladen, solange Regeldaten vorhanden sind. */
  const rd = () => (regeldaten ??= dsa5Regeldaten(db));
  let optolith: dsa5.OptolithData | null = null;
  /** Optolith-Rohdaten für den Heldenimport, beim ersten Bedarf geladen. */
  const od = () => (optolith ??= readOptolith(opts.optolithDir));
  const app = Fastify({ logger: false, bodyLimit: SYNC_MAX_BYTES, trustProxy: opts.trustProxy ?? false });
  app.register(cookie);
  app.decorateRequest('user', null);

  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'same-origin');
    reply.header('Content-Security-Policy', CSP);
    // Isolierung erlaubt mehrere Threads für die Transkription (SharedArrayBuffer).
    reply.header('Cross-Origin-Opener-Policy', 'same-origin');
    reply.header('Cross-Origin-Embedder-Policy', 'require-corp');
    reply.header('Cross-Origin-Resource-Policy', 'same-origin');
    reply.header('Permissions-Policy', 'microphone=(self), camera=(self), geolocation=(), payment=()');
  });

  app.addHook('preHandler', async (req, reply) => {
    req.user = userForSession(db, req.cookies[COOKIE]);
    // A cookie can change in another tab while a previous account still has work queued.
    const expectedAccount = req.headers['x-wuerfelchronist-account'];
    if (expectedAccount && req.user && expectedAccount !== req.user.id)
      return reply.code(409).send({ error: 'konto-gewechselt' });
  });

  const requireUser = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.user) return reply.code(401).send({ error: 'nicht-angemeldet' });
  };
  const requireAdmin = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.user?.isAdmin) return reply.code(403).send({ error: 'nur-admin' });
  };

  // ---------- Anmeldung ----------
  app.get('/api/setup', async () => ({ needsSetup: countUsers(db) === 0 }));

  /** Erster Start: das erste Konto wird Administrator. Danach gesperrt. */
  app.post('/api/setup', async (req, reply) => {
    if (opts.allowWebSetup === false) return reply.code(403).send({ error: 'ersteinrichtung-nur-verwaltung' });
    if (countUsers(db) > 0) return reply.code(409).send({ error: 'bereits-eingerichtet' });
    const body = z
      .object({ username: z.string().min(2).max(40), displayName: z.string().min(1).max(80), password: z.string().min(10).max(200) })
      .parse(req.body);
    const user = await createFirstUser(db, body);
    if (!user) return reply.code(409).send({ error: 'bereits-eingerichtet' });
    return { user };
  });

  app.post('/api/auth/login', async (req, reply) => {
    const body = z.object({ username: z.string(), password: z.string() }).parse(req.body);
    const r = await login(db, body.username, body.password);
    if (!r.ok) return reply.code(r.reason === 'gesperrt' ? 429 : 401).send({ error: r.reason });
    reply.setCookie(COOKIE, r.sessionId, {
      httpOnly: true,
      sameSite: 'strict',
      secure: opts.secureCookies ?? false,
      path: '/',
      maxAge: 30 * 86_400,
    });
    return { user: r.user };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    const sid = req.cookies[COOKIE];
    if (sid) logout(db, sid);
    reply.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/api/auth/me', {
    onRequest: async (_req, reply) => { reply.header('Cache-Control', 'no-store'); },
    preHandler: requireUser,
  }, async (req) => ({ user: req.user }));

  app.get('/api/preferences/appearance', { preHandler: requireUser }, async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    return readAppearance(db, req.user!.id);
  });
  app.put('/api/preferences/appearance', { preHandler: requireUser, bodyLimit: 1024 }, async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    const saved = writeAppearance(db, req.user!.id, AppearanceState.parse(req.body));
    return saved ?? reply.code(409).send({ error: 'darstellung-geaendert' });
  });

  app.post('/api/auth/passwort', { preHandler: requireUser }, async (req, reply) => {
    const body = z.object({ alt: z.string(), neu: z.string().min(10).max(200) }).parse(req.body);
    if (!(await changePassword(db, req.user!.id, body.alt, body.neu, req.cookies[COOKIE]))) return reply.code(403).send({ error: 'altes-passwort-falsch' });
    return { ok: true };
  });

  // ---------- Konten (nur Admin) ----------
  app.get('/api/users', { preHandler: [requireUser, requireAdmin] }, async () => ({ users: listUsers(db) }));

  app.post('/api/users', { preHandler: [requireUser, requireAdmin] }, async (req, reply) => {
    const body = z
      .object({ username: z.string().trim().min(2).max(40), displayName: z.string().trim().min(1).max(80), password: z.string().min(10).max(200) })
      .parse(req.body);
    if (listUsers(db).some((u) => u.username.toLowerCase() === body.username.toLowerCase()))
      return reply.code(409).send({ error: 'name-vergeben' });
    return { user: await createUser(db, body) };
  });

  app.put('/api/users/:id/passwort', { preHandler: [requireUser, requireAdmin] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = z.object({ passwort: z.string().min(10).max(200) }).parse(req.body);
    if (!listUsers(db).some((u) => u.id === id)) return reply.code(404).send({ error: 'nicht-gefunden' });
    await setPassword(db, id, body.passwort, id === req.user!.id ? req.cookies[COOKIE] : undefined);
    return { ok: true };
  });

  // ---------- Globale Würfelmerkmale (keine persönlichen Würfelsätze) ----------
  app.get('/api/wuerfelmuster', { preHandler: requireUser }, async (req, reply) => {
    const { revision } = z.object({ revision: z.string().regex(/^[a-f0-9]{64}$/).optional() }).parse(req.query);
    reply.header('Cache-Control', 'no-store');
    return globaleMuster(db, revision);
  });
  app.post('/api/wuerfelmuster', { preHandler: requireUser, bodyLimit: 4096 }, async (req, reply) => {
    const m = pruefeGlobalMuster(req.body);
    if (!m) return reply.code(400).send({ error: 'ungueltiges-wuerfelmerkmal' });
    const status = musterEinreichen(db, req.user!.id, m);
    if (status === 'tageslimit' || status === 'warteschlange-voll') return reply.code(429).send({ error: status });
    if (status === 'widerspruch') return reply.code(409).send({ error: status });
    return { status };
  });
  app.get('/api/wuerfelmuster/verwaltung', { preHandler: [requireUser, requireAdmin] }, async (req, reply) => {
    const q = z.object({ status: z.enum(['wartend', 'freigegeben']).default('wartend'), offset: z.coerce.number().int().min(0).max(1000).default(0) }).parse(req.query);
    reply.header('Cache-Control', 'no-store');
    return musterVerwaltung(db, q.status === 'freigegeben', q.offset);
  });
  app.put('/api/wuerfelmuster/verwaltung/:id', { preHandler: [requireUser, requireAdmin], bodyLimit: 1024 }, async (req, reply) => {
    const { id } = z.object({ id: z.string().regex(/^[a-f0-9]{64}$/) }).parse(req.params);
    const { aktion } = z.object({ aktion: z.enum(['freigeben', 'entfernen']) }).strict().parse(req.body);
    const status = musterEntscheiden(db, id, aktion);
    if (status !== 'ok') return reply.code(status === 'nicht-gefunden' ? 404 : 409).send({ error: status });
    return { ok: true };
  });

  // ---------- Datensicherung (nur Admin) ----------
  if (opts.sicherungDir) {
    const dir = opts.sicherungDir;
    app.get('/api/admin/sicherungen', { preHandler: [requireUser, requireAdmin] }, async () => ({ sicherungen: sicherungenAuflisten(dir) }));
    app.post('/api/admin/sicherungen', { preHandler: [requireUser, requireAdmin] }, async () => ({
      sicherung: await sicherungAnlegen(db, dir, { vonHand: true }),
    }));
    app.get('/api/admin/sicherungen/:datei', { preHandler: [requireUser, requireAdmin] }, async (req, reply) => {
      const { datei } = req.params as { datei: string };
      const s = sicherungenAuflisten(dir).find((x) => x.datei === datei);
      if (!s) return reply.code(404).send({ error: 'nicht-gefunden' });
      reply.header('Content-Type', 'application/gzip');
      reply.header('Content-Disposition', `attachment; filename="${s.datei}"`);
      return reply.send(createReadStream(resolve(dir, s.datei)));
    });
  }

  // ---------- Bibliothek ----------
  app.get('/api/library', { preHandler: requireUser }, async (req) => {
    const q = z
      .object({
        system: SystemId,
        kind: z.string().optional(),
        q: z.string().max(200).optional(),
        limit: z.coerce.number().int().min(1).max(200).optional(),
        offset: z.coerce.number().int().min(0).optional(),
      })
      .parse(req.query);
    return searchLibrary(db, q);
  });

  app.get('/api/library/:id', { preHandler: requireUser }, async (req, reply) => {
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const entry = getEntry(db, id);
    if (!entry) return reply.code(404).send({ error: 'nicht-gefunden' });
    return { entry, check: checkEntry(entry, req.user!.locale, rd()) };
  });

  /** Helden-Export aus Optolith umwandeln (Optolith hat die Regeln bereits geprüft). Speichert nichts; der Held wird als Dokument abgeglichen. */
  app.post('/api/heroes/optolith', { preHandler: requireUser }, async (req, reply) => {
    const body = z
      .object({ id: z.string().min(1), name: z.string(), clientVersion: z.string().optional() })
      .passthrough()
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'keinOptolithHeld' });
    const locale = req.user!.locale;
    const held = dsa5.optolithHeldZuDsa5(body.data as unknown as dsa5.OptolithHeldExport, od(), locale);
    return { held };
  });

  /**
   * D&D-Beyond-Charakter abrufen (muss in D&D Beyond auf „öffentlich“ stehen) und umwandeln.
   * Der Abruf läuft über den Server, weil D&D Beyond Browser-Anfragen fremder Seiten nicht zulässt.
   */
  app.post('/api/heroes/dndbeyond', { preHandler: requireUser }, async (req, reply) => {
    const { link } = z.object({ link: z.string().min(1).max(500) }).parse(req.body);
    const id = dnd2024.dndBeyondId(link);
    if (!id) return reply.code(400).send({ error: 'ungueltiger-link' });
    let res: Response;
    try {
      res = await (opts.fetcher ?? fetch)(dnd2024.dndBeyondApiUrl(id), { signal: AbortSignal.timeout(15_000), headers: { accept: 'application/json' } });
    } catch {
      return reply.code(502).send({ error: 'nicht-erreichbar' });
    }
    if (res.status === 401 || res.status === 403 || res.status === 404) return reply.code(404).send({ error: 'nicht-oeffentlich' });
    if (!res.ok) return reply.code(502).send({ error: 'nicht-erreichbar' });
    let roh: unknown;
    try {
      roh = await res.json();
    } catch {
      return reply.code(502).send({ error: 'nicht-erreichbar' });
    }
    if ((roh as { success?: boolean }).success === false) return reply.code(404).send({ error: 'nicht-oeffentlich' });
    try {
      return dnd2024.dndBeyondZuHeld(roh);
    } catch {
      return reply.code(422).send({ error: 'kein-charakter' });
    }
  });

  /** Werteblock einfügen: erkennt Werte und prüft sie, speichert aber noch nichts. */
  app.post('/api/library/parse', { preHandler: requireUser }, async (req) => {
    const body = z.object({ system: SystemId, text: z.string().min(1).max(50_000) }).parse(req.body);
    const parsed = body.system === 'dnd2024' ? dnd2024.parseDndStatblock(body.text) : dsa5.parseDsa5Werteblock(body.text);
    const preview: LibraryEntry = {
      id: `${body.system}:werteblock:${randomUUID()}`,
      system: body.system,
      kind: 'kreatur',
      name: parsed.name ?? '',
      origin: 'werteblock',
      tags: [],
      data: parsed.value as unknown as Record<string, unknown>,
      rulings: [],
      updatedAt: new Date().toISOString(),
    };
    return { preview, recognized: parsed.recognized, unsure: parsed.unsure, check: checkEntry(preview, req.user!.locale, rd()) };
  });

  app.put('/api/library/:id', { preHandler: requireUser }, async (req, reply) => {
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const existing = getEntry(db, id);
    if (existing?.origin === 'regeldaten') {
      // Regeldaten bleiben unverändert; Abweichungen werden als Variante angelegt.
      return reply.code(409).send({ error: 'regeldaten-schreibgeschuetzt' });
    }
    const entry = normalizeLibraryEntry({ ...(req.body as object), id, updatedAt: new Date().toISOString() });
    if (entry.origin === 'regeldaten') return reply.code(403).send({ error: 'regeldaten-schreibgeschuetzt' });
    const check = checkEntry(entry, req.user!.locale, rd());
    upsertEntry(db, entry);
    return { entry, check };
  });

  /** Für den Offline-Speicher: alle Bibliothekseinträge seit einer Änderungsnummer, seitenweise. */
  app.get('/api/library-changes', { preHandler: requireUser }, async (req) => {
    const q = z.object({ since: z.coerce.number().int().min(0).default(0), limit: z.coerce.number().int().min(1).max(2000).default(1000) }).parse(req.query);
    const rows = db.prepare('SELECT entry, seq FROM library WHERE seq > ? ORDER BY seq LIMIT ?').all(q.since, q.limit) as { entry: string; seq: number }[];
    return { entries: rows.map((r) => JSON.parse(r.entry) as LibraryEntry), cursor: rows.at(-1)?.seq ?? q.since, more: rows.length === q.limit, stand: datenstand(db) };
  });

  app.get('/api/rulesets', { preHandler: requireUser }, async () => ({ rulesets: listRulesets(db) }));

  // ---------- Abgleich ----------
  app.post('/api/sync', { preHandler: requireUser }, async (req) => sync(db, req.user!.id, SyncRequest.parse(req.body)));

  app.get('/api/health', async () => ({ ok: true }));

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof z.ZodError) return reply.code(400).send({ error: 'ungueltig', details: err.issues });
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) console.error(err);
    return reply.code(status).send({ error: status >= 500 ? 'serverfehler' : (err as Error).message });
  });

  // Öffentliche Sprach- und Würfelmodelle: der Browser lädt sie vom eigenen Server.
  if (opts.modelleDir) {
    mkdirSync(opts.modelleDir, { recursive: true });
    app.register(fastifyStatic, { root: opts.modelleDir, prefix: '/modelle/', decorateReply: false, wildcard: true, maxAge: '30d', immutable: true });
  }
  if (opts.webRoot && existsSync(opts.webRoot)) {
    app.register(fastifyStatic, { root: opts.webRoot, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      const path = req.url.split('?', 1)[0]!;
      const navigation = (req.method === 'GET' || req.method === 'HEAD') && req.headers.accept?.includes('text/html');
      if (!navigation || /^\/(?:api|modelle|assets|ort)(?:\/|$)/.test(path) || /\.[^/]+$/.test(path))
        return reply.code(404).send({ error: 'nicht-gefunden' });
      return reply.sendFile('index.html');
    });
  }
  return app;
}
