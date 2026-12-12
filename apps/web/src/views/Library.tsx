import { dnd2024, type dsa5, normalizeLibraryEntry, type CheckedIssue, type LibraryEntry, type SystemId } from '@wuerfelchronist/shared';
import { Fragment, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useApp } from '../lib/app-context';
import { useViewItem, useViewTab } from '../lib/view-state';
import { store, type LocalStore } from '../lib/store';
import { WerteblockImport } from './WerteblockImport';
import { VorlagenHinweis } from './GegnerAuswahl';
import { Dsa5RegelView } from './Dsa5Eintrag';

interface Hit {
  id: string;
  name: string;
  kind: string;
  origin: string;
  variantOf: string | null;
  status?: string;
}

export interface Check {
  ok: boolean;
  issues: CheckedIssue[];
  messages: string[];
}

const KINDS: Record<SystemId, { id: string; de: string; en: string }[]> = {
  dnd2024: [
    { id: 'kreatur', de: 'Monster', en: 'Monsters' },
    { id: 'zauber', de: 'Zauber', en: 'Spells' },
    { id: 'zustand', de: 'Zustände', en: 'Conditions' },
    { id: 'gegenstand', de: 'Ausrüstung', en: 'Equipment' },
    { id: 'magischer-gegenstand', de: 'Magische Gegenstände', en: 'Magic items' },
    { id: 'talentmerkmal', de: 'Talente', en: 'Feats' },
    { id: 'klasse', de: 'Klassen', en: 'Classes' },
    { id: 'spezies', de: 'Spezies', en: 'Species' },
  ],
  dsa5: [
    { id: 'alle', de: 'Alle Kategorien', en: 'All categories' },
    { id: 'kreatur', de: 'Kreaturen', en: 'Creatures' },
    { id: 'nsc', de: 'NSCs', en: 'NPCs' },
    { id: 'zauber', de: 'Zauber', en: 'Spells' },
    { id: 'liturgie', de: 'Liturgien', en: 'Liturgies' },
    { id: 'sonderfertigkeit', de: 'Sonderfertigkeiten', en: 'Special abilities' },
    { id: 'vorteil', de: 'Vorteile', en: 'Advantages' },
    { id: 'nachteil', de: 'Nachteile', en: 'Disadvantages' },
    { id: 'talent', de: 'Talente', en: 'Skills' },
    { id: 'waffe', de: 'Waffen', en: 'Weapons' },
    { id: 'ruestung', de: 'Rüstungen', en: 'Armor' },
    { id: 'gegenstand', de: 'Ausrüstung', en: 'Equipment' },
    { id: 'magischer-gegenstand', de: 'Artefakte', en: 'Artifacts' },
    { id: 'alchimie', de: 'Alchimie', en: 'Alchemy' },
    { id: 'zustand', de: 'Zustände', en: 'Conditions' },
  ],
};

async function searchOffline(db: LocalStore, system: SystemId, kind: string, q: string): Promise<{ hits: Hit[]; total: number }> {
  const needle = q.trim().toLowerCase();
  const rows = kind === 'alle' ? db.library.where('system').equals(system) : db.library.where('[system+kind]').equals([system, kind]);
  const all = await rows.toArray();
  const hits = all
    .filter((e) => !needle || e.name.toLowerCase().includes(needle) || e.entry.tags.some(t => t.toLowerCase().includes(needle)))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((e) => ({ id: e.id, name: e.name, kind: e.kind, origin: e.entry.origin, status: e.entry.rulesetVersion === 'regelwiki-bestiarium' ? e.entry.tags[1] : undefined, variantOf: e.entry.variantOf ?? null }));
  return { hits: hits.slice(0, 100), total: hits.length };
}

export function LibraryView({ system }: { system: SystemId }) {
  return <SystemBibliothek key={system} system={system} />;
}

function SystemBibliothek({ system }: { system: SystemId }) {
  const { t, locale, online } = useApp();
  const [db] = useState(() => store);
  const [kind, setKind] = useViewTab(system === 'dsa5' ? 'alle' : 'kreatur', KINDS[system].map((kind) => kind.id));
  const [q, setQ] = useState('');
  const [selected, setSelected] = useViewItem();
  const [importOpen, setImportOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const searchKey = JSON.stringify([db.name, system, kind, q, online, reload]);
  const [search, setSearch] = useState<{ key: string; hits: Hit[]; total: number; error: boolean }>({ key: '', hits: [], total: 0, error: false });
  const searching = search.key !== searchKey;
  const result = searching ? { hits: [], total: 0, error: false } : search;

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      const run = online
        ? api<{ hits: Hit[]; total: number }>(`/api/library?system=${system}${kind === 'alle' ? '' : `&kind=${kind}`}&q=${encodeURIComponent(q)}&limit=100`, { accountId: db.accountId }).catch(() =>
            searchOffline(db, system, kind, q),
          )
        : searchOffline(db, system, kind, q);
      void run.then((result) => { if (!cancelled) setSearch({ key: searchKey, ...result, error: false }); })
        .catch(() => { if (!cancelled) setSearch({ key: searchKey, hits: [], total: 0, error: true }); });
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [db, system, kind, q, online, reload]);

  return (
    <>
      <header className="page-header">
        <div className="page-heading-copy"><p className="eyebrow">{t(`system.${system}`)}</p><h1>{t('bib.titel')}</h1></div>
        <button type="button" className="primary" onClick={() => setImportOpen((v) => !v)} aria-expanded={importOpen}>
          {t('bib.werteblock')}
        </button>
      </header>

      {importOpen && <WerteblockImport system={system} initialKind={kind === 'nsc' ? 'nsc' : 'kreatur'}
        onSaved={(savedKind) => { setQ(''); setKind(savedKind); setReload((n) => n + 1); }} />}

      <div className="library-tools">
        <label className="field">
          {locale === 'de' ? 'Kategorie' : 'Category'}
          <select value={kind} onChange={(event) => { setKind(event.target.value); setQ(''); }}>
            {KINDS[system].map((kind) => <option key={kind.id} value={kind.id}>{kind[locale]}</option>)}
          </select>
        </label>
        <label className="field grow">
          {t('bib.suche')}
          <input type="search" placeholder={t('bib.suche')} value={q} onChange={(event) => setQ(event.target.value)} />
        </label>
      </div>

      <div className="library-layout">
        <section className="library-index" aria-label={t('bib.titel')}>
          <div className="row" style={{ padding: 12 }}>
            <strong className="grow">{kindLabel(system, kind, locale)}</strong>
            <span className="muted" role="status">{searching ? locale === 'de' ? 'Suche läuft …' : 'Searching …' : t('bib.treffer', { n: result.total })}</span>
          </div>
          {result.error ? <p className="error" role="alert">{locale === 'de' ? 'Die Bibliothek konnte nicht gelesen werden. Versuche es erneut.' : 'The library could not be read. Try again.'}<button type="button" onClick={() => setReload((n) => n + 1)}>{locale === 'de' ? 'Erneut versuchen' : 'Retry'}</button></p> : searching ? null : result.hits.length === 0 ? (
            <p className="muted" style={{ padding: '0 16px 16px' }}>{system === 'dsa5' && !q.trim() && (kind === 'nsc' || kind === 'kreatur')
              ? locale === 'de' ? 'Noch keine Werteblöcke vorhanden. Aktualisiere die Regelwerke auf dem Server oder wähle „Werteblock einfügen“.' : 'No stat blocks yet. Update the rules on the server or choose “Paste stat block”.'
              : t('bib.leer')}</p>
          ) : (
            <ul className="library-results">
              {result.hits.map((h) => (
                <li key={h.id}>
                  <button type="button" className="library-entry" aria-describedby={kind === 'alle' || h.origin !== 'regeldaten' || h.status ? `library-origin-${h.id}` : undefined} aria-current={selected === h.id ? 'true' : undefined} onClick={() => setSelected(h.id)}>{h.name}</button>
                  {(kind === 'alle' || h.origin !== 'regeldaten' || h.status) && <small id={`library-origin-${h.id}`} className="muted">{h.status ? locale === 'de' ? h.status : h.status === 'Kreaturenvorlage' ? 'Template' : 'Incomplete' : kind === 'alle' ? kindLabel(system, h.kind, locale) : h.origin}</small>}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="library-detail">{selected ? <EntryDetail key={selected} id={selected} system={system} db={db} /> : <p className="muted">{locale === 'de' ? 'Wähle einen Eintrag, um Werte und Quelle zu sehen.' : 'Select an entry to see its stats and source.'}</p>}</section>
      </div>
    </>
  );
}

/** Unterarten aus den Optolith-Daten, die neben der Bibliotheksart angezeigt werden. */
const ART: Record<string, { de: string; en: string }> = {
  zauberspruch: { de: 'Zauberspruch', en: 'Spell' }, zaubertrick: { de: 'Zaubertrick', en: 'Cantrip' }, ritual: { de: 'Ritual', en: 'Ritual' },
  schelmenzauber: { de: 'Schelmenzauber', en: 'Rogue spell' }, hexenfluch: { de: 'Hexenfluch', en: 'Curse' }, elfenlied: { de: 'Elfenlied', en: 'Elven song' },
  zaubertanz: { de: 'Zaubertanz', en: 'Magical dance' }, zaubermelodie: { de: 'Zaubermelodie', en: 'Magical melody' },
  herrschaftsritual: { de: 'Herrschaftsritual', en: 'Domination ritual' }, animistenkraft: { de: 'Animistenkraft', en: 'Animist force' },
  geodenritual: { de: 'Geodenritual', en: 'Geode ritual' }, zibiljaritual: { de: 'Zibiljaritual', en: 'Zibilja ritual' },
  zeremonie: { de: 'Zeremonie', en: 'Ceremony' }, segen: { de: 'Segen', en: 'Blessing' }, status: { de: 'Status', en: 'State' },
};

function kindLabel(system: SystemId, kind: string, locale: 'de' | 'en'): string {
  return KINDS[system].find((k) => k.id === kind)?.[locale] ?? kind;
}

function EntryDetail({ id, system, db }: { id: string; system: SystemId; db: LocalStore }) {
  const { online, locale } = useApp();
  const [data, setData] = useState<{ entry: LibraryEntry; check: Check | null } | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    setData(undefined);
    const load = async () => {
      if (online) {
        try {
          return await api<{ entry: LibraryEntry; check: Check }>(`/api/library/${encodeURIComponent(id)}`, { accountId: db.accountId });
        } catch {
          /* offline weiter */
        }
      }
      const local = await db.library.get(id);
      return local ? { entry: local.entry, check: null } : null;
    };
    void load().then((next) => { if (!cancelled) setData(next?.entry.system === system ? next : null); })
      .catch(() => { if (!cancelled) setData(null); });
    return () => { cancelled = true; };
  }, [db, id, system, online]);
  if (data === undefined) return <div className="panel muted" role="status">{locale === 'de' ? 'Eintrag wird geladen …' : 'Loading entry …'}</div>;
  if (!data) return <p className="panel muted" role="status">{locale === 'de' ? 'Dieser Eintrag ist nicht verfügbar. Wähle einen anderen Eintrag oder stelle die Verbindung zum Server wieder her.' : 'This entry is unavailable. Select another entry or reconnect to the server.'}</p>;
  let entry = data.entry;
  let invalid = false;
  try { entry = normalizeLibraryEntry(entry); } catch { invalid = true; }
  const check = invalid ? { ok: false, issues: [], messages: [] } : data.check;
  return (
    <article className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <span className="label">{kindLabel(entry.system, entry.kind, locale)}{entry.system === 'dsa5' && typeof entry.data?.art === 'string' && ART[entry.data.art] ? ` · ${ART[entry.data.art]![locale]}` : ''}</span>
        <h2>{entry.name}</h2>
      </div>
      {check && <CheckBox check={check} />}
      {invalid ? (
        <details><summary>{locale === 'de' ? 'Originaldaten' : 'Original data'}</summary><pre style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(entry.data, null, 2)}</pre></details>
      ) : entry.system === 'dnd2024' && entry.kind === 'kreatur' ? (
        <DndMonsterView m={entry.data as unknown as dnd2024.DndMonster} />
      ) : entry.system === 'dsa5' && (entry.kind === 'nsc' || entry.kind === 'kreatur') ? (
        <Dsa5StatBlock data={entry.data as dsa5.Dsa5Kreatur} />
      ) : entry.system === 'dsa5' && entry.origin === 'regeldaten' ? (
        <Dsa5RegelView data={entry.data} />
      ) : (
        <GenericData data={entry.data} />
      )}
      {entry.source && (
        <p className="muted" style={{ fontSize: 12 }}>
          {entry.source.url ? <a href={entry.source.url} target="_blank" rel="noreferrer">{entry.source.title}</a> : entry.source.title}
          {entry.source.page ? `, S. ${entry.source.page}` : ''}
          {entry.source.license ? <><br />{entry.source.license}</> : null}
        </p>
      )}
    </article>
  );
}

export function CheckBox({ check }: { check: Check }) {
  const { t, locale } = useApp();
  if (check.issues.length === 0) return check.ok
    ? <p className="ok">{t('bib.geprueft')}</p>
    : <p className="error" role="alert">{locale === 'de' ? 'Dieser Eintrag enthält ungültige Werte. Prüfe die Originaldaten und importiere den korrigierten Eintrag erneut.' : 'This entry contains invalid values. Check the original data and import the corrected entry again.'}</p>;
  const items = check.issues.map((issue, n) => ({ issue, msg: check.messages[n] }));
  const open = items.filter((x) => !x.issue.ruling);
  const ruled = items.filter((x) => x.issue.ruling);
  const line = ({ issue, msg }: (typeof items)[number], n: number) => (
    <li key={n} className={issue.ruling ? 'ruled' : undefined}>
      {msg}
      {issue.ruling && ` (${t('bib.slEntscheid')}: ${issue.ruling.reason})`}
      {issue.sourceUrl && (
        <>
          {' '}
          <a href={issue.sourceUrl} target="_blank" rel="noreferrer">{t('regel.oeffnen')}</a>
        </>
      )}
    </li>
  );
  return (
    <>
      {open.length > 0 ? (
        <div className="warn" role="note">
          <strong>{t('bib.hinweise', { n: open.length })}</strong>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{open.map(line)}</ul>
        </div>
      ) : (
        <p className="ok">{t('bib.geprueftMitEntscheid')}</p>
      )}
      {ruled.length > 0 && (
        <details className="rulings">
          <summary>{t('bib.slEntscheide', { n: ruled.length })}</summary>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{ruled.map(line)}</ul>
        </details>
      )}
    </>
  );
}

const ABIL: [keyof dnd2024.DndMonster['abilities'], string][] = [
  ['str', 'STR'], ['dex', 'DEX'], ['con', 'CON'], ['int', 'INT'], ['wis', 'WIS'], ['cha', 'CHA'],
];

export function DndMonsterView({ m }: { m: dnd2024.DndMonster }) {
  const cr = m.cr === null ? '–' : m.cr === 0.125 ? '1/8' : m.cr === 0.25 ? '1/4' : m.cr === 0.5 ? '1/2' : String(m.cr);
  const speed = Object.entries(m.speed).filter(([, v]) => typeof v === 'string').map(([k, v]) => (k === 'walk' ? v : `${k} ${v}`)).join(', ');
  const bonuses = (values: Record<string, number> | undefined) => Object.entries(values ?? {}).map(([k, v]) => `${k.length === 3 ? k.toUpperCase() : k} ${v >= 0 ? '+' : ''}${v}`).join(', ');
  const details = Object.entries(m.details ?? {});
  const rows: [string, string, RegExp][] = [
    ['Saving Throws', bonuses(m.savingThrows), /^saving throws$/i],
    ['Skills', bonuses(m.skills), /^skills$/i],
    ['Vulnerabilities', (m.damageVulnerabilities ?? []).join(', '), /vulnerabilities$/i],
    ['Resistances', (m.damageResistances ?? []).join(', '), /resistances$/i],
    ['Damage Immunities', (m.damageImmunities ?? []).join(', '), /^(damage )?immunities$/i],
    ['Condition Immunities', (m.conditionImmunities ?? []).join(', '), /^(condition )?immunities$/i],
    ['Senses', Object.entries(m.senses ?? {}).map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`).join(', '), /^senses$/i],
    ['Languages', m.languages ?? '', /^languages$/i],
    ['Gear', m.gear ?? '', /^gear$/i],
    ['Forms', (m.forms ?? []).join(', '), /^forms$/i],
  ];
  const visibleDetails = [...rows.filter(([, value, re]) => value && !details.some(([label]) => re.test(label))).map(([label, value]): [string, string] => [label, value]), ...details];
  const block = (title: string, list: { name: string; desc: string }[]) =>
    list.length > 0 && (
      <div>
        <h3>{title}</h3>
        {list.map((a) => (
          <p key={a.name} style={{ margin: '6px 0' }}><strong>{a.name}.</strong> {a.desc}</p>
        ))}
      </div>
    );
  return (
    <>
      <p className="muted" style={{ margin: 0 }}>{[m.size, m.type, m.alignment].filter(Boolean).join(', ')}</p>
      <div className="row">
        <span><strong>AC</strong> {m.ac ?? '–'}</span>
        <span><strong>HP</strong> {m.hp ?? '–'}{m.hpFormula ? ` (${m.hpFormula})` : ''}</span>
        {m.initiative != null && <span><strong>Initiative</strong> {m.initiative >= 0 ? '+' : ''}{m.initiative}</span>}
        <span><strong>Speed</strong> {speed || '–'}</span>
        <span><strong>CR</strong> {cr} ({m.xp ?? '–'} XP{m.xpInLair != null ? ` / ${m.xpInLair} XP in lair` : ''}; PB +{m.proficiencyBonus ?? '–'})</span>
      </div>
      <div className="stat-grid">
        {ABIL.map(([k, label]) => (
          <div key={k}><div className="label">{label}</div><strong>{m.abilities[k] ?? '–'}</strong> <span className="muted">{dnd2024.formatModifier(m.abilities[k])}</span></div>
        ))}
      </div>
      {visibleDetails.length > 0 && <dl className="facts">{visibleDetails.map(([label, value]) => <Fragment key={label}><dt>{label}</dt><dd>{value}</dd></Fragment>)}</dl>}
      {block('Traits', m.traits)}
      {block('Actions', m.actions)}
      {block('Bonus Actions', m.bonusActions)}
      {block('Reactions', m.reactions)}
      {block('Legendary Actions', m.legendaryActions)}
      {(m.unparsed ?? []).length > 0 && <div className="warn-text"><strong>Ungeprüfte Angaben</strong><ul>{m.unparsed.map((line, i) => <li key={i}>{line}</li>)}</ul></div>}
      {m.rawText && <details className="no-print"><summary>Originaltext</summary><pre style={{ whiteSpace: 'pre-wrap' }}>{m.rawText}</pre></details>}
      {m.sourceData && <details className="no-print"><summary>Originaldaten (SRD)</summary><pre style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(m.sourceData, null, 2)}</pre></details>}
    </>
  );
}

function Dsa5StatBlock({ data }: { data: dsa5.Dsa5Kreatur }) {
  const { locale } = useApp();
  const values = { LeP: data.lep, AsP: data.asp, KaP: data.kap, INI: data.ini, AW: data.aw, VW: data.vw, SK: data.sk, ZK: data.zk, GS: data.gs, RS: data.rs, BE: data.be };
  return (
    <>
      <VorlagenHinweis k={data} />
      {data.typus && <div>{data.typus}</div>}
      {[data.eigenschaften, values].map((group, i) => (
        <div className="row" key={i}>
          {Object.entries(group).map(([label, value]) => value != null && <span key={label}><strong>{label}</strong> {value}</span>)}
        </div>
      ))}
      {data.angriffe.map((a, i) => (
        <div key={i}><strong>{a.name}</strong> {[a.at != null && 'AT ' + a.at, a.pa != null && 'PA ' + a.pa, a.fk != null && 'FK ' + a.fk, a.tp && 'TP ' + a.tp, a.rw && 'RW ' + a.rw].filter(Boolean).join(' · ')}</div>
      ))}
      {data.sonderfertigkeiten.length > 0 && <div><strong>{locale === 'de' ? 'Sonderfertigkeiten' : 'Special abilities'}</strong> {data.sonderfertigkeiten.join(', ')}</div>}
      {data.zauber.length > 0 && <div><strong>{locale === 'de' ? 'Zauber' : 'Spells'}</strong> {data.zauber.map(z => [z.name, z.fw].join(' ').trim()).join(', ')}</div>}
      {data.notizen && <details><summary>{locale === 'de' ? 'Notizen und Quellenwerte' : 'Notes and source values'}</summary>
        <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{data.notizen}</p>
      </details>}
    </>
  );
}

function GenericData({ data }: { data: Record<string, unknown> }) {
  const desc = data.description ?? data.desc;
  const text = typeof desc === 'string' ? desc : Array.isArray(desc) ? desc.filter((part) => typeof part === 'string').join('\n\n') : '';
  const rest = Object.entries(data).filter(([k, v]) => !['description', 'desc'].includes(k) && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'));
  return (
    <>
      {rest.length > 0 && (
        <dl style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '4px 12px', margin: 0 }}>
          {rest.map(([k, v]) => (
            <div key={k} style={{ display: 'contents' }}><dt className="muted">{k}</dt><dd style={{ margin: 0 }}>{String(v)}</dd></div>
          ))}
        </dl>
      )}
      {text && <div className="prose">{text}</div>}
    </>
  );
}
