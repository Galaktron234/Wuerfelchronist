import { z } from 'zod';
import { LibraryEntry } from './library';

/**
 * Austauschformat: ein Abenteuer (mit Szenen, NSCs, Quests, Begegnungen, Spielabenden)
 * oder ein Komplett-Backup als eine JSON-Datei. Audio bleibt immer auf dem Gerät.
 */

export const AUSTAUSCH_FORMAT = 'wuerfelchronist';
export const AUSTAUSCH_VERSION = 1;

export const ExportDoc = z.object({
  id: z.string(),
  type: z.string(),
  system: z.string().nullable(),
  parentId: z.string().nullable(),
  data: z.record(z.string(), z.unknown()),
});
export type ExportDoc = z.infer<typeof ExportDoc>;

export const Austausch = z.object({
  format: z.literal(AUSTAUSCH_FORMAT),
  version: z.number().int().min(1).max(AUSTAUSCH_VERSION),
  art: z.enum(['abenteuer', 'backup']),
  titel: z.string(),
  exportiertAm: z.string(),
  docs: z.array(ExportDoc),
  /** Eigene Bibliothekseinträge (Werteblöcke), auf die die Dokumente verweisen. Regeldaten bringt jeder Server selbst mit. */
  bibliothek: z.array(LibraryEntry).default([]),
});
export type Austausch = z.infer<typeof Austausch>;

/** Alle Zeichenketten in einem Wert einsammeln (für Verweise auf Dokumente und Bibliothek). */
export function zeichenketten(v: unknown, out = new Set<string>()): Set<string> {
  if (typeof v === 'string') out.add(v);
  else if (Array.isArray(v)) for (const x of v) zeichenketten(x, out);
  else if (v && typeof v === 'object') for (const x of Object.values(v)) zeichenketten(x, out);
  return out;
}

/** Ersetzt Zeichenketten, die genau einer alten ID entsprechen, durch die neue ID (tief). */
export function idsErsetzen<T>(v: T, map: Map<string, string>): T {
  if (typeof v === 'string') return (map.get(v) ?? v) as T;
  if (Array.isArray(v)) return v.map((x) => idsErsetzen(x, map)) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, idsErsetzen(x, map)])) as T;
  return v;
}

/** Regelpfade enthalten Dokument-IDs als Segmente (z. B. szene.szene:uuid.probe.p1). */
function entscheidPfadeErsetzen(data: Record<string, unknown>, map: Map<string, string>): Record<string, unknown> {
  if (!Array.isArray(data.entscheide)) return data;
  const refs = [...map].sort(([a], [b]) => b.length - a.length);
  return { ...data, entscheide: data.entscheide.map((value: unknown) => {
    if (!value || typeof value !== 'object' || !('path' in value) || typeof value.path !== 'string') return value;
    const path = value.path;
    // Nur Pfade ändern, keine Begründungen oder freien Texte. Ein Durchlauf verhindert doppelte Ersetzungen.
    const replaced = path.split('.').map((part) => map.get(part) ?? part).join('.');
    if (replaced !== path) return { ...value, path: replaced };
    // Historische/importierte IDs dürfen selbst Punkte enthalten; nur vollständige Pfadsegmente ersetzen.
    for (const [oldId, newId] of refs) {
      const start = path.indexOf(`.${oldId}`);
      if (start >= 0 && (start + oldId.length + 1 === path.length || path[start + oldId.length + 1] === '.')) {
        return { ...value, path: path.slice(0, start + 1) + newId + path.slice(start + oldId.length + 1) };
      }
    }
    return value;
  }) };
}

/**
 * Ein Abenteuer mit allem, was darunter hängt, plus seine Kampagne und die zugeordneten Helden.
 * `alle` sind die nicht gelöschten Dokumente des Kontos.
 */
export function abenteuerSammeln(alle: ExportDoc[], abenteuerId: string): ExportDoc[] {
  const nachId = new Map(alle.map((d) => [d.id, d]));
  const abenteuer = nachId.get(abenteuerId);
  if (!abenteuer || abenteuer.type !== 'abenteuer') throw new Error(`Abenteuer ${abenteuerId} nicht gefunden`);
  const kinder = new Map<string, ExportDoc[]>();
  for (const d of alle) if (d.parentId) kinder.set(d.parentId, [...(kinder.get(d.parentId) ?? []), d]);
  const out: ExportDoc[] = [];
  const kampagne = abenteuer.parentId ? nachId.get(abenteuer.parentId) : undefined;
  if (kampagne) out.push(kampagne);
  const stapel = [abenteuer];
  while (stapel.length) {
    const d = stapel.pop()!;
    out.push(d);
    stapel.push(...(kinder.get(d.id) ?? []));
  }
  const heldIds = Array.isArray(abenteuer.data.heldIds) ? (abenteuer.data.heldIds as string[]) : [];
  for (const h of heldIds) {
    const held = nachId.get(h);
    if (held) out.push(held);
  }
  return out;
}

export interface ImportPlan {
  /** Neu anzulegende Dokumente (mit ggf. neuen IDs). */
  docs: ExportDoc[];
  /** Übersprungen, weil schon vorhanden (Helden, bzw. alles beim Backup ohne Überschreiben). */
  uebersprungen: number;
  /** ID des importierten Abenteuers (bei art = abenteuer). */
  abenteuerId: string | null;
}

/**
 * Abenteuer als Kopie einplanen: alle Dokumente bekommen neue IDs, Verweise werden umgeschrieben.
 * Helden behalten ihre ID und werden nur angelegt, wenn es sie noch nicht gibt.
 * Mit `zielKampagneId` wird das Abenteuer in eine vorhandene Kampagne gehängt (die Kampagne aus der Datei entfällt).
 */
export function abenteuerImportPlanen(a: Austausch, vorhanden: Set<string>, neueId: (type: string) => string, zielKampagneId: string | null = null): ImportPlan {
  const abenteuer = a.docs.find((d) => d.type === 'abenteuer');
  if (!abenteuer) throw new Error('Die Datei enthält kein Abenteuer.');
  const map = new Map<string, string>();
  let uebersprungen = 0;
  const docs: ExportDoc[] = [];
  for (const d of a.docs) {
    if (d.type === 'held') continue;
    if (d.type === 'kampagne' && zielKampagneId) {
      map.set(d.id, zielKampagneId);
      continue;
    }
    map.set(d.id, neueId(d.type));
  }
  for (const d of a.docs) {
    if (d.type === 'held') {
      if (vorhanden.has(d.id)) uebersprungen++;
      else docs.push(d);
      continue;
    }
    if (d.type === 'kampagne' && zielKampagneId) continue;
    docs.push({ ...d, id: map.get(d.id)!, parentId: d.parentId ? (map.get(d.parentId) ?? d.parentId) : null, data: entscheidPfadeErsetzen(idsErsetzen(d.data, map), map) });
  }
  return { docs, uebersprungen, abenteuerId: map.get(abenteuer.id)! };
}

/** Backup einplanen: IDs bleiben; vorhandene Dokumente nur mit `ueberschreiben`. */
export function backupImportPlanen(a: Austausch, vorhanden: Set<string>, ueberschreiben: boolean): ImportPlan {
  const docs = a.docs.filter((d) => ueberschreiben || !vorhanden.has(d.id));
  return { docs, uebersprungen: a.docs.length - docs.length, abenteuerId: null };
}

/** Eigene Bibliothekseinträge, auf die die Dokumente verweisen. */
export function bibliothekSammeln(docs: ExportDoc[], eigene: LibraryEntry[]): LibraryEntry[] {
  const refs = zeichenketten(docs.map((d) => d.data));
  return eigene.filter((e) => e.origin !== 'regeldaten' && refs.has(e.id));
}

export function austauschDateiname(titel: string): string {
  const slug = titel.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'export';
  return `${slug}.wuerfelchronist.json`;
}
