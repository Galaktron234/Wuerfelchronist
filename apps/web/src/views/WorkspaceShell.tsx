import type { Abenteuer, Kampagne } from '@wuerfelchronist/shared';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useApp, type Section } from '../lib/app-context';
import { useDoc, type Doc } from '../lib/docs';
import type { UiKey } from '../lib/i18n';
import { routeHash } from '../lib/navigation';
import { APP_NAME, ZeichenKlein } from '../marke';
import { AufnahmeStatus } from './Aufnahme';
import { KonflikteKnopf } from './Konflikte';
import { KameraStatus } from './WuerfelKamera';

const WORKSPACE_SECTIONS: Section[] = ['abenteuer', 'spieltisch', 'logbuch'];
const PREPARATION_SECTIONS: Section[] = ['bibliothek', 'begegnungen', 'helden', 'wuerfelkamera'];

/** Navigation owns no camera, recording or editor state; those outlive page changes. */
export function WorkspaceShell({ abenteuer, children, syncStatus = 'idle' }: { syncStatus?: 'running' | 'error' | 'idle'; abenteuer: Doc<Abenteuer> | null; children: ReactNode }) {
  const { t, user, locale, section, go, href, online, pending, loggingOut, navigationPending, logout } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const preparationKey = `wuerfelchronist.${user.id}.preparation-open`;
  const [preparationOpen, setPreparationOpen] = useState(() => {
    try { return localStorage.getItem(preparationKey) !== 'false'; } catch { return true; }
  });
  const togglePreparation = () => {
    setPreparationOpen(!preparationOpen);
    try { localStorage.setItem(preparationKey, String(!preparationOpen)); } catch { /* Keep the tab state. */ }
  };
  const shellRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const previousLocation = useRef(`${abenteuer?.id ?? ''}:${section}`);
  const kampagne = useDoc<Kampagne>(abenteuer?.doc.parentId ?? null);
  const location = `${abenteuer?.id ?? ''}:${section}`;
  const destination = (target: Section) => href?.(target) ?? routeHash({ section: target, abenteuerId: abenteuer?.id ?? null });

  useLayoutEffect(() => {
    const header = headerRef.current, shell = shellRef.current;
    if (!header || !shell) return;
    const measure = () => shell.style.setProperty('--workspace-header-height', `${Math.ceil(header.getBoundingClientRect().height)}px`);
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (previousLocation.current === location) return;
    previousLocation.current = location;
    setMenuOpen(false);
    mainRef.current?.focus({ preventScroll: true });
  }, [location]);

  const navigate = (event: MouseEvent<HTMLAnchorElement>, next: Section) => {
    // Keep native links for opening a different page in a new tab or window.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (loggingOut || navigationPending) return;
    go(next);
    if (next === section) {
      setMenuOpen(false);
      mainRef.current?.focus({ preventScroll: true });
    }
  };
  const link = (target: Section, className = 'workspace-link') => (
    <a key={target} className={className} href={destination(target)} onClick={(event) => navigate(event, target)}
      aria-current={section === target ? 'page' : undefined}>
      {t(`nav.${target}` as UiKey)}
    </a>
  );

  return (
    <div ref={shellRef} className="shell workspace" data-section={section}>
      <a className="skip-link" href="#arbeitsbereich" onClick={(event) => { event.preventDefault(); mainRef.current?.focus(); }}>{locale === 'de' ? 'Zum Inhalt' : 'Skip to content'}</a>
      <header ref={headerRef} className="workspace-header no-print" inert={loggingOut}>
        <nav className="workspace-navigation" aria-label={locale === 'de' ? 'Hauptnavigation' : 'Main navigation'}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && menuOpen && event.currentTarget.contains(event.target as Node)) {
              setMenuOpen(false);
              menuRef.current?.focus();
            }
          }}>
          <div className="workspace-masthead">
            <a className="workspace-brand" href={destination('uebersicht')} onClick={(event) => navigate(event, 'uebersicht')}>
              <ZeichenKlein size={26} /><span>{APP_NAME[locale]}</span>
            </a>
            {abenteuer && (
              <a className="workspace-context" href={destination('abenteuer')} onClick={(event) => navigate(event, 'abenteuer')}>
                <span className="workspace-context-meta">{kampagne?.data.name ? `${kampagne.data.name} · ` : ''}{abenteuer.data.system === 'dsa5' ? 'DSA5' : 'D&D 2024'}</span>
                <strong>{abenteuer.data.name}</strong>
              </a>
            )}
            <div className="workspace-identity"><span>{user.displayName || user.username}</span>{user.displayName && user.displayName !== user.username && <small>{user.username}</small>}</div>
            <button ref={menuRef} type="button" className="workspace-menu-toggle" aria-expanded={menuOpen}
              aria-controls="navigation-bereiche" onClick={() => setMenuOpen((open) => !open)}>
              {locale === 'de' ? 'Bereiche' : 'Sections'}
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d={menuOpen ? 'M4 4l8 8M12 4l-8 8' : 'M3 5h10M3 8h10M3 11h10'} /></svg>
            </button>
          </div>
          <div id="navigation-bereiche" className="workspace-menu" data-open={menuOpen}>
            <div className="workspace-primary">
              {link('uebersicht')}
              {abenteuer && WORKSPACE_SECTIONS.map((target) => link(target))}
            </div>
            {abenteuer && <div className="workspace-preparation">
              <button type="button" className="workspace-link" aria-expanded={preparationOpen} aria-controls="preparation-links" onClick={togglePreparation}>
                {t('nav.vorbereitung')}
              </button>
              <div id="preparation-links" className="workspace-secondary" hidden={!preparationOpen}>
                {PREPARATION_SECTIONS.map((target) => link(target))}
              </div>
            </div>}
            <div className="workspace-account">
              {link('einstellungen')}
              <button type="button" className="workspace-signout" disabled={loggingOut} onClick={logout}>{t('einst.abmelden')}</button>
            </div>
          </div>
        </nav>
        <div className="workspace-live" role="group" aria-label={locale === 'de' ? 'Laufende Aufnahme und Kamera' : 'Active recording and camera'}>
          <AufnahmeStatus />{abenteuer && <KameraStatus />}
        </div>
      </header>
      <main ref={mainRef} id="arbeitsbereich" className="main workspace-main" tabIndex={-1} inert={loggingOut} aria-busy={navigationPending || undefined}>
        {children}
      </main>
      <footer className="workspace-footer no-print" inert={loggingOut}>
        <div className="workspace-sync" role="status">
          <span className="connection-state" data-online={online}>{online ? t('status.online') : t('status.offline')}</span>
          {pending > 0 ? <span>{t('status.wartend', { n: pending })}</span> : online && (
            <span>{syncStatus === 'running' ? t('status.laeuft') : syncStatus === 'error' ? t('status.fehler') : t('status.synchron')}</span>
          )}
        </div>
        <KonflikteKnopf />
        <span className="workspace-footer-context">{abenteuer ? `${abenteuer.data.system === 'dsa5' ? 'DSA5' : 'D&D 2024'} · ${abenteuer.data.name}` : locale === 'de' ? 'Spielleiter-Arbeitsbereich' : 'Game master workspace'}</span>
      </footer>
    </div>
  );
}
