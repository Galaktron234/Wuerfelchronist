import { DEFAULT_APPEARANCE, type AppearanceState } from '@wuerfelchronist/shared';
import type { DB } from './db/database';

export function readAppearance(db: DB, accountId: string): AppearanceState {
  const row = db.prepare('SELECT theme_id, allow_adventure_theme, revision FROM appearance_preferences WHERE user_id = ?')
    .get(accountId) as { theme_id: AppearanceState['themeId']; allow_adventure_theme: number; revision: number } | undefined;
  return row ? { themeId: row.theme_id, allowAdventureTheme: row.allow_adventure_theme === 1, revision: row.revision }
    : { ...DEFAULT_APPEARANCE, revision: 0 };
}

/** A stale device must merge its changed fields with the new account preference first. */
export function writeAppearance(db: DB, accountId: string, value: AppearanceState): AppearanceState | null {
  return db.transaction(() => {
    const current = readAppearance(db, accountId);
    if (current.revision !== value.revision) return null;
    if (current.themeId === value.themeId && current.allowAdventureTheme === value.allowAdventureTheme) return current;
    const next = { ...value, revision: current.revision + 1 };
    db.prepare(`INSERT INTO appearance_preferences (user_id, theme_id, allow_adventure_theme, revision) VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET theme_id = excluded.theme_id, allow_adventure_theme = excluded.allow_adventure_theme, revision = excluded.revision`)
      .run(accountId, next.themeId, next.allowAdventureTheme ? 1 : 0, next.revision);
    return next;
  }).immediate();
}
