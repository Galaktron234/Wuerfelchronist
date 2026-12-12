import { normalizeLibraryEntry, type LibraryEntry, type SystemId } from '@wuerfelchronist/shared';
import { nextSeq, type DB } from './db/database';

/** Text für die Volltextsuche: Name, Schlagworte und flache Werte. */
function searchText(e: LibraryEntry): string {
  const parts: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === 'string') parts.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(e.data);
  return parts.join(' ').slice(0, 20_000);
}

export function upsertEntry(db: DB, entry: LibraryEntry): void {
  const e = normalizeLibraryEntry(entry);
  const seq = nextSeq(db);
  db.prepare(
    `INSERT INTO library (id, system, kind, name, origin, variant_of, ruleset_version, entry, updated_at, seq)
     VALUES (@id, @system, @kind, @name, @origin, @variantOf, @rulesetVersion, @entry, @updatedAt, @seq)
     ON CONFLICT(id) DO UPDATE SET system=excluded.system, kind=excluded.kind, name=excluded.name,
       origin=excluded.origin, variant_of=excluded.variant_of, ruleset_version=excluded.ruleset_version,
       entry=excluded.entry, updated_at=excluded.updated_at, seq=excluded.seq`,
  ).run({
    id: e.id,
    system: e.system,
    kind: e.kind,
    name: e.name,
    origin: e.origin,
    variantOf: e.variantOf ?? null,
    rulesetVersion: e.rulesetVersion ?? null,
    entry: JSON.stringify(e),
    updatedAt: e.updatedAt,
    seq,
  });
  db.prepare('DELETE FROM library_fts WHERE id = ?').run(e.id);
  db.prepare('INSERT INTO library_fts (id, name, tags, text) VALUES (?, ?, ?, ?)').run(
    e.id,
    e.name,
    e.tags.join(' '),
    searchText(e),
  );
}

export interface SearchQuery {
  system: SystemId;
  kind?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

export interface SearchHit {
  id: string;
  name: string;
  kind: string;
  origin: string;
  variantOf: string | null;
  status: string | null;
}

/** Suche mit Präfix je Wort; Namenstreffer zuerst. */
export function searchLibrary(db: DB, query: SearchQuery): { hits: SearchHit[]; total: number } {
  const limit = Math.min(query.limit ?? 50, 200);
  const offset = query.offset ?? 0;
  const where = ['l.system = @system'];
  const params: Record<string, unknown> = { system: query.system, limit, offset };
  if (query.kind) {
    where.push('l.kind = @kind');
    params.kind = query.kind;
  }
  let from = 'library l';
  let order = 'l.name COLLATE NOCASE';
  const terms = (query.q ?? '')
    .split(/\s+/)
    .map((t) => t.replace(/["*^():]/g, ''))
    .filter(Boolean);
  if (terms.length > 0) {
    from = 'library_fts f JOIN library l ON l.id = f.id';
    where.push('library_fts MATCH @match');
    params.match = terms.map((t) => `"${t}"*`).join(' ');
    params.exact = terms.join(' ');
    // Exakter Name zuerst, dann Namensanfang, dann Relevanz.
    order = "(l.name = @exact COLLATE NOCASE) DESC, (l.name LIKE @exact || '%') DESC, bm25(library_fts, 0, 10, 3, 1), l.name COLLATE NOCASE";
  }
  const w = where.join(' AND ');
  const total = (db.prepare(`SELECT COUNT(*) n FROM ${from} WHERE ${w}`).get(params) as { n: number }).n;
  const hits = db
    .prepare(
      `SELECT l.id, l.name, l.kind, l.origin, l.variant_of variantOf,
         CASE WHEN l.ruleset_version = 'regelwiki-bestiarium' THEN json_extract(l.entry, '$.tags[1]') END AS status FROM ${from} WHERE ${w} ORDER BY ${order} LIMIT @limit OFFSET @offset`,
    )
    .all(params) as SearchHit[];
  return { hits, total };
}

export function getEntry(db: DB, id: string): LibraryEntry | null {
  const r = db.prepare('SELECT entry FROM library WHERE id = ?').get(id) as { entry: string } | undefined;
  return r ? (JSON.parse(r.entry) as LibraryEntry) : null;
}

export function recordRuleset(db: DB, system: SystemId, version: string, count: number): void {
  db.prepare(
    `INSERT INTO rulesets (system, version, imported_at, entry_count) VALUES (?, ?, ?, ?)
     ON CONFLICT(system, version) DO UPDATE SET imported_at = excluded.imported_at, entry_count = excluded.entry_count`,
  ).run(system, version, new Date().toISOString(), count);
}

export function listRulesets(db: DB): { system: string; version: string; importedAt: string; entryCount: number }[] {
  return db
    .prepare('SELECT system, version, imported_at importedAt, entry_count entryCount FROM rulesets ORDER BY imported_at DESC')
    .all() as never;
}
