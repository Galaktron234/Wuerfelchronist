import { z } from 'zod';
import { DndMonster } from '../systems/dnd2024/monster';
import { Dsa5Kreatur } from '../systems/dsa5/kreatur';

export const SystemId = z.enum(['dsa5', 'dnd2024']);
export type SystemId = z.infer<typeof SystemId>;

export const EntryKind = z.enum([
  'kreatur',
  'nsc',
  'zauber',
  'liturgie',
  'talent',
  'sonderfertigkeit',
  'vorteil',
  'nachteil',
  'waffe',
  'ruestung',
  'gegenstand',
  'magischer-gegenstand',
  'zustand',
  'klasse',
  'spezies',
  'hintergrund',
  'talentmerkmal',
  'alchimie',
  'regel',
]);
export type EntryKind = z.infer<typeof EntryKind>;

export const SourceRef = z.object({
  /** Buch, Dokument oder Webseite. */
  title: z.string().min(1),
  page: z.string().optional(),
  url: z.url().optional(),
  /** Lizenzhinweis, z. B. für SRD-Inhalte. */
  license: z.string().optional(),
});
export type SourceRef = z.infer<typeof SourceRef>;

export const SlRulingSchema = z.object({
  ruleId: z.string(),
  targetId: z.string(),
  path: z.string().optional(),
  reason: z.string().min(1),
  author: z.string(),
  decidedAt: z.string(),
});

export const LibraryEntry = z.object({
  id: z.string(),
  system: SystemId,
  kind: EntryKind,
  name: z.string().min(1),
  /** Herkunft: aus Regeldaten, aus eingefügtem Werteblock oder von Hand. */
  origin: z.enum(['regeldaten', 'werteblock', 'manuell']),
  source: SourceRef.optional(),
  variantOf: z.string().optional(),
  tags: z.array(z.string()).default([]),
  /** Systemspezifische Werte; geprüft durch den Systemadapter. */
  data: z.record(z.string(), z.unknown()),
  rulings: z.array(SlRulingSchema).default([]),
  /** Version der Regeldaten, aus der der Eintrag stammt. */
  rulesetVersion: z.string().optional(),
  updatedAt: z.string(),
});
export type LibraryEntry = z.infer<typeof LibraryEntry>;

/** Validate structured values once at the storage boundary and retain schema defaults. */
export function normalizeLibraryEntry(input: unknown): LibraryEntry {
  const entry = LibraryEntry.parse(input);
  const schema = entry.system === 'dnd2024' && entry.kind === 'kreatur' ? DndMonster
    : entry.system === 'dsa5' && (entry.kind === 'kreatur' || entry.kind === 'nsc') ? Dsa5Kreatur : null;
  // Custom fields remain available in exports; recognized fields get validated defaults.
  return schema ? { ...entry, data: { ...entry.data, ...schema.parse(entry.data) } } : entry;
}
