import { createHash } from 'node:crypto';
import { parse, type DefaultTreeAdapterTypes as Html } from 'parse5';
import { dsa5, type LibraryEntry } from '@wuerfelchronist/shared';

const origin = 'https://dsa.ulisses-regelwiki.de';
const start = origin + '/bestiarium.html';
export const WIKI_VERSION = 'regelwiki-bestiarium';
const maxBytes = 1_000_000;

function wikiUrl(href: string, base: string): string | null {
  const url = URL.parse(href, base);
  if (!url || url.origin !== origin || url.username || url.password || url.search || !url.pathname.endsWith('.html')) return null;
  url.hash = '';
  return url.href;
}

const attr = (node: Html.Element, key: string) => node.attrs.find(a => a.name === key)?.value;
const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Der Contao-Unterbaum steht vor #main. Verweise aus Regeltexten gehören nicht zum Index. */
export function readPage(html: string, url: string) {
  const links = new Map<string, string>();
  let base = url;
  let main = '';
  function visit(node: Html.Node, article = false): string {
    if ('value' in node) return article ? node.value : '';
    if (!('childNodes' in node)) return '';
    const tag = 'tagName' in node ? node.tagName : '';
    if (['script', 'style', 'noscript', 'template', 'footer'].includes(tag)) return '';
    if ('attrs' in node) {
      if (tag === 'base') base = new URL(attr(node, 'href') ?? url, url).href;
      if (tag === 'a' && attr(node, 'class')?.split(/\s+/).includes('ulSubMenu')) {
        const target = wikiUrl(attr(node, 'href') ?? '', base);
        if (target && !links.has(target)) links.set(target, clean(attr(node, 'title') ?? node.childNodes.map(n => visit(n, true)).join('')));
      }
      if (attr(node, 'id') === 'main') {
        main = node.childNodes.map(n => visit(n, true)).join('');
        return '';
      }
    }
    const text = node.childNodes.map(n => visit(n, article)).join('');
    if (tag === 'tr') return clean(text) + '\n';
    if (tag === 'td' || tag === 'th') return ' ' + clean(text) + ' ';
    return /^(p|br|div|li|h[1-6])$/.test(tag) ? text + '\n' : text;
  }
  visit(parse(html));
  return { links, lines: main.split('\n').map(clean).filter(Boolean) };
}

// Manche NSCs führen mehrere Erfahrungsstufen spaltenweise. Reichweiten wie 10/50/80
// sind keine Stufen. Nachträgliche „statt“-Angaben bleiben im Originaltext.
function profiles(lines: string[], title: string) {
  const heading = lines[0]?.match(/^(.+?)\s*\(((?:unerfahren|durchschnittlich|erfahren|kompetent|meisterlich|brillant|legendär)(?:\s*\/\s*\p{L}+)+)\)$/iu);
  if (!heading) return [{ name: title, lines }];
  const levels = heading[2]!.split(/\s*\/\s*/);
  return levels.map((level, index) => ({
    name: heading[1]!.trim() + ' (' + level + ')',
    lines: lines.map(line => line.replace(/\b(MU|KL|IN|CH|FF|GE|KO|KK|LeP|AsP|KaP|INI|AW|VW|SK|ZK|GS|AT|PA|FK|TP)\s+([-\dW+]+(?:\/[-\dW+]+)+)/g,
      (_, key: string, values: string) => {
        const dice = key === 'INI' ? values.match(/\+\d*W\d+$/)?.[0] ?? '' : '';
        const parts = values.slice(0, values.length - dice.length).split('/');
        return key + ' ' + (parts.length === levels.length ? parts[index] + dice : values);
      })),
  }));
}

export function wikiEntries(url: string, title: string, group: string, lines: string[]): LibraryEntry[] {
  const entries: LibraryEntry[] = [];
  const text = lines.join('\n');
  if (text.length > 50_000) return entries;
  const source = text.match(/Publikation(?:en|\(en\))?:\s*([^\n]+?),\s*Seite\s+(\d+)/i);
  const extra = lines.findIndex(line => /^(?:unerfahren|durchschnittlich|erfahren|kompetent|meisterlich|brillant|legendär)\s*:/i.test(line));
  const normalized = (extra < 0 ? lines : lines.slice(0, extra)).map(dsa5.normalisiereWertezeile);
  const variants = profiles(normalized, title);
  for (const profile of variants) {
    const stats = profile.lines.filter(line =>
      /^(MU|KL|IN|CH|FF|GE|KO|KK|LeP|AsP|KaP|INI|VW|AW|SK|ZK|GS|RS\/BE|Sonderfertigkeiten|Zauber|Typus)\b|^[^:]{1,60}:\s*(AT|FK)\s+(?:\d|\(?UK\b)/.test(line));
    const { value } = dsa5.parseDsa5Werteblock([profile.name, ...stats].join('\n'));
    // Keine Fließtexte als Kreaturen und keine zwei ungetrennten Profile zusammenführen.
    const fields = stats.join(' ').match(/\b(?:MU|KL|IN|CH|FF|GE|KO|KK|LeP|AsP|KaP|INI|VW|AW|SK|ZK|GS)\b(?=\s+(?:-?\d|\(?UK\b))/g) ?? [];
    if (new Set(fields).size < 2 && !(fields.length && (value.typus || value.angriffe.length))) continue;
    if (['MU', 'LeP', 'INI'].some(key => fields.filter(f => f === key).length > 1)) continue;
    // Nach der Stufentrennung verbleibende Alternativen sind keine Einzelwerte.
    const raw = stats.join(' ');
    if (/\bLeP\s+\d+\s*(?:\/|[-+]\s*\d|W\d|bis\b|oder\b)/i.test(raw)) value.lep = null;
    if (/\bINI\s+\d+(?:\s*\+\s*\d*W\d+)?\s*(?:\/|bis\b|oder\b)/i.test(raw)) value.ini = null;
    value.sonderfertigkeiten = value.sonderfertigkeiten.filter(sf => !/^(?:keine|-)$/.test(sf));
    const status = value.vorlage ? 'Kreaturenvorlage' : dsa5.fehlendeWerte(value).length ? 'Unvollständig' : null;
    const key = variants.length === 1 ? url : url + '#' + profile.name;
    entries.push({
      id: 'dsa5:wiki:' + createHash('sha256').update(key).digest('hex'),
      name: profile.name, system: 'dsa5', kind: group === 'Kulturschaffende' ? 'nsc' : 'kreatur',
      source: { title: source?.[1] ?? 'DSA Regel-Wiki', page: source?.[2], url, license: '© Ulisses Spiele' },
      origin: 'regeldaten', rulesetVersion: WIKI_VERSION, tags: status ? [group, status] : [group], rulings: [],
      data: { ...value, notizen: text },
      updatedAt: new Date().toISOString(),
    });
  }
  return entries;
}

export async function downloadPage(url: string): Promise<string | null> {
  const response = await fetch(url, {
    redirect: 'error', signal: AbortSignal.timeout(30_000),
    headers: { 'User-Agent': 'Wuerfelchronist/1 (private Bestiarium-Aktualisierung)', Accept: 'text/html' },
  });
  if (response.status === 404 || response.status === 410) return null;
  if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/html')) {
    throw new Error('HTTP ' + response.status + ' – keine HTML-Seite');
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('Seite zu groß');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function bestiary(
  load: (url: string) => Promise<string | null>,
  log: (msg: string) => void = console.log,
  verbose = false,
) {
  const queue = new Map([[start, { title: 'Bestiarium', group: '' }]]);
  const entries: LibraryEntry[] = [];
  let pages = 0, overview = 0, missing = 0, unreadable = 0, descriptions = 0;
  for (const [url, { title, group }] of queue) {
    if (queue.size > 3000) throw new Error('Unerwartet viele Bestiarium-Seiten.');
    let html;
    try { html = await load(url); }
    catch (error) { throw new Error(url + ' – ' + String(error)); }
    const { links, lines } = readPage(html ?? '', url);
    if (url === start && ![...links.values()].includes('Kulturschaffende')) throw new Error('Bestiarium-Index fehlt oder hat sich geändert.');
    for (const [link, name] of links) {
      if (name && !queue.has(link)) queue.set(link, { title: name, group: group || name });
    }
    const found = group ? wikiEntries(url, title, group, lines) : [];
    entries.push(...found);
    if (!found.length) {
      let reason: string;
      if (html === null) { missing++; reason = 'Nicht erreichbar (404/410)'; }
      else if (links.size) { overview++; reason = 'Übersicht'; }
      else if (!lines.length || lines.join('\n').length > 50_000 || lines.some(line => /\b(?:MU|LeP|INI)\b/.test(line))) {
        unreadable++;
        reason = 'Werteblock nicht sicher lesbar';
      } else { descriptions++; reason = 'Beschreibungsseite ohne Werte'; }
      if (verbose) log(reason + ' – ' + url);
    } else if (verbose) {
      for (const e of found) {
        const k = e.data as dsa5.Dsa5Kreatur;
        const fields = dsa5.fehlendeWerte(k);
        const info = k.vorlage ? 'Vorlage (Ursprungskörper)' : fields.length ? 'Fehlt: ' + fields.join(', ') : 'vollständig';
        log(e.name + ' – ' + info + ' – ' + url);
      }
    }
    if (++pages % 25 === 0 || pages === 1) log(`Regel-Wiki: ${pages}/${queue.size} bekannte Seiten, ${entries.length} Werteblöcke`);
  }
  const nsc = entries.filter(e => e.kind === 'nsc').length;
  if (!nsc || nsc === entries.length) throw new Error('Bestiarium unvollständig – NSCs oder Kreaturen fehlen.');
  const templates = entries.filter(e => e.data.vorlage).length;
  const partial = entries.filter(e => !e.data.vorlage && dsa5.fehlendeWerte(e.data as dsa5.Dsa5Kreatur).length > 0).length;
  log(`Regel-Wiki · Kreaturen: ${entries.length - nsc} · NSCs: ${nsc}`);
  log(`Davon vollständig: ${entries.length - templates - partial} · Vorlagen: ${templates} · Unvollständig: ${partial}`);
  log(`Ohne Import · Übersichten: ${overview} · Beschreibungsseiten: ${descriptions} · Nicht erreichbar (404/410): ${missing} · Nicht sicher lesbar: ${unreadable}`);
  return entries;
}
