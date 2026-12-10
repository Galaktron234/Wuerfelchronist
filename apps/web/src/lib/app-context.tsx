import type { Locale, SystemId } from '@wuerfelchronist/shared';
import { createContext, useContext } from 'react';
import type { User } from './api';
import { tr, type UiKey } from './i18n';

export interface AppState {
  user: User;
  locale: Locale;
  setLocale(l: Locale): void;
  themeId: string;
  setThemeId(id: string): void;
  allowAdventureTheme?: boolean;
  setAllowAdventureTheme?(allow: boolean): void;
  effectiveThemeId?: string;
  appearanceStatus?: 'loading' | 'synced' | 'pending' | 'error';
  appearanceStorageError?: boolean;
  online: boolean;
  pending: number;
  logout(): void;
  loggingOut?: boolean;
  /** Gewähltes Abenteuer (Dokument-ID) oder null. */
  abenteuerId: string | null;
  abenteuerSystem: SystemId | null;
  setAbenteuerId(id: string | null): void;
  section: Section;
  go(section: Section): void;
  href?(section: Section): string;
  navigationPending?: boolean;
  view?: { tab?: string; item?: string };
  setView?(patch: { tab?: string | null; item?: string | null }, options?: { replace?: boolean }): void;
}

export const SECTIONS = ['uebersicht', 'abenteuer', 'bibliothek', 'begegnungen', 'helden', 'spieltisch', 'wuerfelkamera', 'logbuch', 'einstellungen'] as const;
export type Section = (typeof SECTIONS)[number];

export function sichtbareBereiche(system: SystemId | null): readonly Section[] {
  return system ? SECTIONS : ['uebersicht', 'einstellungen'];
}

export function erlaubterBereich(section: Section, system: SystemId | null): Section {
  return sichtbareBereiche(system).includes(section) ? section : 'uebersicht';
}

export const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState & { t: (k: UiKey, p?: Record<string, string | number>) => string } {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('AppContext fehlt');
  return { ...ctx, t: (k, p) => tr(ctx.locale, k, p) };
}
