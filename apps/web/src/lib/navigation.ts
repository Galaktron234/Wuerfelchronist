import { SECTIONS, type Section } from './app-context';

export interface ViewState { tab?: string; item?: string }
export interface AppRoute extends ViewState {
  section: Section;
  abenteuerId: string | null;
  invalid?: boolean;
}
export const OVERVIEW: AppRoute = { section: 'uebersicht', abenteuerId: null };
const invalid = (): AppRoute => ({ ...OVERVIEW, invalid: true });
const isSection = (value: string): value is Section => (SECTIONS as readonly string[]).includes(value);
const validId = (value: string) => value.length > 0 && value.length <= 300 && !/[\u0000-\u0020\u007f]/.test(value);

/** Hash routes work behind the existing host Nginx without rewriting rules. */
export function parseRoute(hash: string): AppRoute {
  if (!hash || hash === '#') return { ...OVERVIEW };
  if (!hash.startsWith('#/')) return invalid();
  try {
    const [path, query = '', ...extra] = hash.slice(2).split('?');
    if (extra.length) return invalid();
    const segments = path!.split('/').map(decodeURIComponent);
    let route: AppRoute;
    if (segments.length === 1 && (segments[0] === 'uebersicht' || segments[0] === 'einstellungen')) {
      route = { section: segments[0], abenteuerId: null };
    } else if (segments.length === 3 && segments[0] === 'abenteuer' && validId(segments[1]!) && isSection(segments[2]!)) {
      route = { section: segments[2]!, abenteuerId: segments[1]! };
    } else return invalid();
    const params = new URLSearchParams(query);
    if ([...params.keys()].some((key) => key !== 'tab' && key !== 'item') || params.getAll('tab').length > 1 || params.getAll('item').length > 1) return invalid();
    const tab = params.get('tab'), item = params.get('item');
    if (tab !== null) {
      if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,40}$/.test(tab)) return invalid();
      route.tab = tab;
    }
    if (item !== null) {
      if (!validId(item)) return invalid();
      route.item = item;
    }
    return route;
  } catch { return invalid(); }
}

export function routeHash(route: AppRoute): string {
  const path = route.abenteuerId
    ? `abenteuer/${encodeURIComponent(route.abenteuerId)}/${route.section}`
    : route.section;
  const params = new URLSearchParams();
  if (route.tab) params.set('tab', route.tab);
  if (route.item) params.set('item', route.item);
  const query = params.toString();
  return `#/${path}${query ? `?${query}` : ''}`;
}

export function routeForSection(route: AppRoute, section: Section): AppRoute {
  if (!route.abenteuerId && section !== 'uebersicht' && section !== 'einstellungen') return { ...OVERVIEW };
  return section === route.section && !route.invalid ? route : { section, abenteuerId: route.abenteuerId };
}

const viewKey = (accountId: string, route: AppRoute) => `wuerfelchronist.view.${encodeURIComponent(accountId)}.${encodeURIComponent(route.abenteuerId ?? '')}.${route.section}`;

/** A new section can resume its last subview; search and disclosure state stay transient. */
export function recalledView(accountId: string, route: AppRoute): AppRoute {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(viewKey(accountId, route)) ?? 'null');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return route;
    const { tab, item } = saved as ViewState;
    if ((tab !== undefined && typeof tab !== 'string') || (item !== undefined && typeof item !== 'string')) return route;
    const next = { ...route, tab, item };
    return parseRoute(routeHash(next)).invalid ? route : next;
  } catch { return route; }
}

export function rememberView(accountId: string, route: AppRoute): boolean {
  if (route.invalid) return true;
  try {
    localStorage.setItem(viewKey(accountId, route), JSON.stringify({ tab: route.tab, item: route.item }));
    return true;
  } catch { return false; }
}

export function routeWithView(route: AppRoute, patch: { tab?: string | null; item?: string | null }): AppRoute {
  const next = { ...route };
  if ('tab' in patch) {
    if (patch.tab !== route.tab) delete next.item;
    if (patch.tab) next.tab = patch.tab;
    else delete next.tab;
  }
  if ('item' in patch) {
    if (patch.item) next.item = patch.item;
    else delete next.item;
  }
  return next;
}

export function historyIndex(): number | null {
  const index = (history.state as { wuerfelchronistIndex?: unknown } | null)?.wuerfelchronistIndex;
  return typeof index === 'number' && Number.isSafeInteger(index) ? index : null;
}

export function writeRoute(route: AppRoute, accountId: string, replace = false, hash = routeHash(route)): void {
  const index = historyIndex() ?? 0;
  const state = { ...(history.state as Record<string, unknown> | null), wuerfelchronistAccount: accountId,
    wuerfelchronistIndex: replace ? index : index + 1 };
  history[replace ? 'replaceState' : 'pushState'](state, '', `${location.pathname}${location.search}${hash}`);
}

/** A fresh root opens the overview; only an explicit URL restores a workspace. */
export function initialRoute(accountId: string): AppRoute {
  const owner = (history.state as { wuerfelchronistAccount?: string } | null)?.wuerfelchronistAccount;
  const route = owner && owner !== accountId ? { ...OVERVIEW } : parseRoute(location.hash);
  writeRoute(route, accountId, true, route.invalid ? location.hash : routeHash(route));
  return route;
}
