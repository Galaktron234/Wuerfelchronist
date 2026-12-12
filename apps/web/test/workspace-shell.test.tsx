import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Abenteuer, type Abenteuer as Adventure } from '@wuerfelchronist/shared';
import type { Doc } from '../src/lib/docs';
import { WorkspaceShell } from '../src/views/WorkspaceShell';

const state = vi.hoisted(() => ({
  user: { id: 'alice', username: 'alena', displayName: 'Alena', isAdmin: false, locale: 'de' },
  locale: 'de', section: 'spieltisch', online: true, pending: 0,
  loggingOut: false, navigationPending: false, go: vi.fn(), logout: vi.fn(),
  href: (section: string) => `#/abenteuer/a/${section}`,
  t: (key: string) => ({
    'nav.uebersicht': 'Kampagnen & Abenteuer', 'nav.spieltisch': 'Spieltisch', 'nav.wuerfelkamera': 'Würfelkamera',
    'nav.vorbereitung': 'Vorbereitung', 'nav.abenteuer': 'Abenteuer', 'nav.logbuch': 'Logbuch', 'nav.bibliothek': 'Bibliothek', 'nav.begegnungen': 'Begegnungen', 'nav.helden': 'Helden',
    'nav.einstellungen': 'Einstellungen', 'einst.abmelden': 'Abmelden', 'status.online': 'Online',
    'status.offline': 'Offline', 'status.synchron': 'Alles synchronisiert', 'status.wartend': 'Änderungen ausstehend',
  } as Record<string, string>)[key] ?? key,
}));

vi.mock('../src/lib/app-context', () => ({ useApp: () => state }));
vi.mock('../src/lib/docs', () => ({ useDoc: () => ({ data: { name: 'Die Küstenlande' } }) }));
vi.mock('../src/views/Aufnahme', () => ({ AufnahmeStatus: () => <span>Aufnahme läuft</span> }));
vi.mock('../src/views/WuerfelKamera', () => ({ KameraStatus: () => <span>Kamera läuft</span> }));
vi.mock('../src/views/Konflikte', () => ({ KonflikteKnopf: () => <button type="button">Konflikte lösen</button> }));

const adventure = { id: 'a', data: Abenteuer.parse({ name: 'Die Salzstraße', system: 'dsa5' }), doc: { parentId: 'campaign' } } as Doc<Adventure>;
beforeEach(() => {
  localStorage.clear();
  state.section = 'spieltisch'; state.navigationPending = false; state.loggingOut = false;
  state.go.mockClear(); state.logout.mockClear();
  window.history.replaceState(null, '', '/#/abenteuer/a/spieltisch');
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Workspace shell', () => {
  it('only reports completed sync after both documents and library have finished', () => {
    const shell = (syncStatus: 'running' | 'error' | 'idle') =>
      <WorkspaceShell abenteuer={null} syncStatus={syncStatus}>Inhalt</WorkspaceShell>;
    const view = render(shell('running'));
    expect(view.queryByText('Alles synchronisiert')).toBeNull();
    view.rerender(shell('error'));
    expect(view.queryByText('Alles synchronisiert')).toBeNull();
    view.rerender(shell('idle'));
    expect(view.getByText('Alles synchronisiert')).toBeTruthy();
  });

  it('keeps sticky content below a changing header and disconnects its observer', () => {
    let resize: ResizeObserverCallback | undefined;
    const observe = vi.fn(), disconnect = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: ResizeObserverCallback) { resize = callback; }
      observe = observe;
      disconnect = disconnect;
    });
    let height = 137.2;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ height }) as DOMRect);
    const view = render(<WorkspaceShell abenteuer={adventure}>Inhalt</WorkspaceShell>);
    const shell = view.container.firstElementChild as HTMLElement;
    expect(observe).toHaveBeenCalledWith(view.getByRole('banner'));
    expect(shell.style.getPropertyValue('--workspace-header-height')).toBe('138px');
    height = 198.5;
    act(() => resize!([], {} as ResizeObserver));
    expect(shell.style.getPropertyValue('--workspace-header-height')).toBe('199px');
    view.unmount();
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('only offers account-level navigation without an adventure', () => {
    const view = render(<WorkspaceShell abenteuer={null}><h1>Übersicht</h1></WorkspaceShell>);
    const nav = view.getByRole('navigation', { name: 'Hauptnavigation' });
    expect(within(nav).getByRole('link', { name: 'Kampagnen & Abenteuer' })).toBeDefined();
    expect(within(nav).getByRole('link', { name: 'Einstellungen' })).toBeDefined();
    for (const name of ['Bibliothek', 'Würfelkamera', 'Vorbereitung', 'Spieltisch', 'Helden']) {
      expect(within(nav).queryByRole('link', { name })).toBeNull();
    }
    expect(view.queryByText('Kamera läuft')).toBeNull();
  });

  it('changes preparation only on explicit toggle, even across routes and reloads', () => {
    const shell = () => <WorkspaceShell abenteuer={adventure}>Inhalt</WorkspaceShell>;
    const view = render(shell());
    const toggle = view.getByRole('button', { name: 'Vorbereitung' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggle);
    state.section = 'helden';
    view.rerender(shell());
    expect(view.queryByRole('link', { name: 'Helden' })).toBeNull();
    view.unmount();
    const again = render(shell());
    expect(again.queryByRole('link', { name: 'Helden' })).toBeNull();
    fireEvent.click(again.getByRole('button', { name: 'Vorbereitung' }));
    state.section = 'logbuch';
    again.rerender(shell());
    expect(again.getByRole('link', { name: 'Helden' })).toBeDefined();
  });

  it('keeps real destinations and modified clicks while routing a normal click', () => {
    const view = render(<WorkspaceShell abenteuer={adventure}>Inhalt</WorkspaceShell>);
    const library = view.getByRole('link', { name: 'Bibliothek' });
    expect(library.getAttribute('href')).toBe('#/abenteuer/a/bibliothek');
    expect(fireEvent.click(library, { ctrlKey: true })).toBe(true);
    expect(state.go).not.toHaveBeenCalled();
    expect(fireEvent.click(library)).toBe(false);
    expect(state.go).toHaveBeenCalledWith('bibliothek');
  });

  it('closes the tablet menu and moves focus only after the actual route changes', () => {
    const view = render(<WorkspaceShell abenteuer={adventure}>Inhalt</WorkspaceShell>);
    const toggle = view.getByRole('button', { name: 'Bereiche' });
    fireEvent.click(toggle);
    const library = view.getByRole('link', { name: 'Bibliothek' });
    library.focus();
    fireEvent.click(library);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(library);
    state.section = 'bibliothek';
    view.rerender(<WorkspaceShell abenteuer={adventure}>Bibliothek</WorkspaceShell>);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(view.getByRole('main'));
    expect(view.getByText('Aufnahme läuft')).toBeDefined();
    expect(view.getByText('Kamera läuft')).toBeDefined();
  });

  it('returns Escape to the menu toggle and prevents navigation while saving', () => {
    state.navigationPending = true;
    const view = render(<WorkspaceShell abenteuer={adventure}>Inhalt</WorkspaceShell>);
    const toggle = view.getByRole('button', { name: 'Bereiche' });
    fireEvent.click(toggle);
    const library = view.getByRole('link', { name: 'Bibliothek' });
    library.focus();
    expect(fireEvent.click(library)).toBe(false);
    expect(state.go).not.toHaveBeenCalled();
    fireEvent.keyDown(library, { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
    expect(view.getByRole('main').getAttribute('aria-busy')).toBe('true');
  });

  it('skips to content without replacing the hash router destination', () => {
    const view = render(<WorkspaceShell abenteuer={adventure}>Inhalt</WorkspaceShell>);
    const before = window.location.hash;
    fireEvent.click(view.getByRole('link', { name: 'Zum Inhalt' }));
    expect(document.activeElement).toBe(view.getByRole('main'));
    expect(window.location.hash).toBe(before);
  });
});
