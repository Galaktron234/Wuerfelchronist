import { createHash } from 'node:crypto';
import { GLOBAL_JE_SEITE, GLOBAL_MUSTER_FORMAT, GLOBAL_VERWALTUNG_SEITE, type GlobalMuster, type GlobalMusterStand } from '@wuerfelchronist/shared';
import type { DB } from './db/database';

const MAX_WARTEND = 512;
const MAX_PRO_TAG = 48;
interface Row { id: string; art: GlobalMuster['art']; wert: number; merkmal: string; freigegeben: number }
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const muster = (r: Row): GlobalMuster => ({ format: GLOBAL_MUSTER_FORMAT, art: r.art, wert: r.wert, merkmal: JSON.parse(r.merkmal) as number[] });

export function globaleMuster(db: DB, bekannt?: string): GlobalMusterStand | { format: typeof GLOBAL_MUSTER_FORMAT; revision: string; unveraendert: true } {
  return db.transaction(() => {
    const ids = db.prepare('SELECT id, wert FROM wuerfelmuster WHERE format = ? AND freigegeben = 1 ORDER BY id').all(GLOBAL_MUSTER_FORMAT) as Pick<Row, 'id' | 'wert'>[];
    const revision = sha(ids.map((r) => `${r.id}:${r.wert}`).join('\n'));
    if (bekannt === revision) return { format: GLOBAL_MUSTER_FORMAT, revision, unveraendert: true as const };
    const rows = db.prepare('SELECT id, art, wert, merkmal FROM wuerfelmuster WHERE format = ? AND freigegeben = 1 ORDER BY id').all(GLOBAL_MUSTER_FORMAT) as Row[];
    return { format: GLOBAL_MUSTER_FORMAT, revision, muster: rows.map(muster) };
  })();
}

export function musterEinreichen(db: DB, konto: string, m: GlobalMuster, tag = new Date().toISOString().slice(0, 10)) {
  // Value deliberately excluded: the same shape must not carry contradictory labels for the same die type.
  const merkmal = JSON.stringify(m.merkmal), id = sha(`${m.format}:${m.art}:${merkmal}`);
  return db.transaction(() => {
    const alt = db.prepare('SELECT wert, freigegeben FROM wuerfelmuster WHERE id = ?').get(id) as Pick<Row, 'wert' | 'freigegeben'> | undefined;
    if (alt) return alt.wert !== m.wert ? 'widerspruch' : alt.freigegeben ? 'freigegeben' : 'wartend';
    const limit = db.prepare('SELECT tag, anzahl FROM wuerfelmuster_limit WHERE konto_id = ?').get(konto) as { tag: string; anzahl: number } | undefined;
    if (limit?.tag === tag && limit.anzahl >= MAX_PRO_TAG) return 'tageslimit';
    const count = (db.prepare('SELECT count(*) n FROM wuerfelmuster WHERE format = ? AND freigegeben = 0').get(GLOBAL_MUSTER_FORMAT) as { n: number }).n;
    if (count >= MAX_WARTEND) return 'warteschlange-voll';
    db.prepare('INSERT INTO wuerfelmuster (id, format, art, wert, merkmal) VALUES (?, ?, ?, ?, ?)').run(id, m.format, m.art, m.wert, merkmal);
    db.prepare(`INSERT INTO wuerfelmuster_limit (konto_id, tag, anzahl) VALUES (?, ?, 1)
      ON CONFLICT(konto_id) DO UPDATE SET anzahl = CASE WHEN tag = excluded.tag THEN anzahl + 1 ELSE 1 END, tag = excluded.tag`).run(konto, tag);
    return 'eingereicht';
  }).immediate();
}

export function musterVerwaltung(db: DB, freigegeben: boolean, offset: number) {
  const flag = Number(freigegeben);
  const total = (db.prepare('SELECT count(*) n FROM wuerfelmuster WHERE format = ? AND freigegeben = ?').get(GLOBAL_MUSTER_FORMAT, flag) as { n: number }).n;
  const rows = db.prepare('SELECT * FROM wuerfelmuster WHERE format = ? AND freigegeben = ? ORDER BY rowid LIMIT ? OFFSET ?').all(GLOBAL_MUSTER_FORMAT, flag, GLOBAL_VERWALTUNG_SEITE, offset) as Row[];
  return { total, eintraege: rows.map((r) => ({ id: r.id, muster: muster(r) })) };
}

export function musterEntscheiden(db: DB, id: string, aktion: 'freigeben' | 'entfernen') {
  return db.transaction(() => {
    const row = db.prepare('SELECT art, wert, freigegeben FROM wuerfelmuster WHERE id = ? AND format = ?').get(id, GLOBAL_MUSTER_FORMAT) as Row | undefined;
    if (!row) return 'nicht-gefunden';
    if (aktion === 'entfernen') { db.prepare('DELETE FROM wuerfelmuster WHERE id = ?').run(id); return 'ok'; }
    if (row.freigegeben) return 'ok';
    const n = (db.prepare('SELECT count(*) n FROM wuerfelmuster WHERE format = ? AND freigegeben = 1 AND art = ? AND wert = ?').get(GLOBAL_MUSTER_FORMAT, row.art, row.wert) as { n: number }).n;
    if (n >= GLOBAL_JE_SEITE) return 'seite-voll';
    db.prepare('UPDATE wuerfelmuster SET freigegeben = 1 WHERE id = ?').run(id);
    return 'ok';
  }).immediate();
}
