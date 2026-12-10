import { z } from 'zod';

export const AppearancePreferences = z.object({
  themeId: z.enum(['aventurien', 'duester']),
  allowAdventureTheme: z.boolean(),
}).strict();
export type AppearancePreferences = z.infer<typeof AppearancePreferences>;

export const AppearanceState = AppearancePreferences.extend({ revision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER) });
export type AppearanceState = z.infer<typeof AppearanceState>;

export const DEFAULT_APPEARANCE: AppearancePreferences = { themeId: 'aventurien', allowAdventureTheme: false };
