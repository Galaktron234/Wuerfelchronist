import { z } from 'zod';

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
