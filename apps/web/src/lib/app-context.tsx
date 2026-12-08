import type { Locale } from '@slz/shared';
import { createContext, useContext } from 'react';
import type { User } from './api';
import { tr, type UiKey } from './i18n';

export interface AppState {
  user: User;
  locale: Locale;
  setLocale(l: Locale): void;
  themeId: string;
  setThemeId(id: string): void;
  online: boolean;
  pending: number;
  logout(): void;
}

export const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState & { t: (k: UiKey, p?: Record<string, string | number>) => string } {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('AppContext fehlt');
  return { ...ctx, t: (k, p) => tr(ctx.locale, k, p) };
}
