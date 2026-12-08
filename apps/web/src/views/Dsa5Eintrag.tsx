import { Fragment, type ReactNode } from 'react';
import { useApp } from '../lib/app-context';

/** Optolith-Texte enthalten etwas Markdown und vereinzelt HTML. Hier ohne innerHTML dargestellt. */
function inline(text: string, keyBase: string): ReactNode[] {
  const clean = text.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '');
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|\*([^*]+)\*|\n/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let n = 0;
  while ((m = re.exec(clean))) {
    if (m.index > last) out.push(clean.slice(last, m.index));
    const key = `${keyBase}-${n++}`;
    if (m[1] !== undefined) out.push(<strong key={key}>{m[1]}</strong>);
    else if (m[2] !== undefined) out.push(<em key={key}>{m[2]}</em>);
    else out.push(<br key={key} />);
    last = re.lastIndex;
  }
  if (last < clean.length) out.push(clean.slice(last));
  return out;
}

export function RegelText({ text }: { text: string }) {
  const blocks = text.trim().split(/\n\s*\n/);
  return (
    <div className="prose">
      {blocks.map((b, i) => {
        const lines = b.split('\n');
        if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
          return (
            <ul key={i}>
              {lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*[-*]\s+/, ''), `${i}-${j}`)}</li>)}
            </ul>
          );
        }
        return <p key={i}>{inline(b.trim(), String(i))}</p>;
      })}
    </div>
  );
}

type Werte = Record<string, unknown> & { special?: Record<string, unknown> };
type Text = Record<string, unknown>;

const L = {
  de: {
    probe: 'Probe', ic: 'Steigerung', merkmal: 'Merkmal', traditionen: 'Tradition', aspekte: 'Aspekt',
    castingTime: 'Zauberdauer', aeCost: 'AsP-Kosten', kpCost: 'KaP-Kosten', range: 'Reichweite', duration: 'Wirkungsdauer', target: 'Zielkategorie',
    cost: 'AP-Wert', apValue: 'AP-Wert', levels: 'Stufen', prerequisites: 'Voraussetzungen', enc: 'Belastung', tools: 'Werkzeuge',
    kampftechnik: 'Kampftechnik', tp: 'TP', lw: 'L+S', atpa: 'AT/PA-Mod', rw: 'Reichweite', rs: 'RS', be: 'BE', price: 'Preis', weight: 'Gewicht', gruppe: 'Gruppe',
    quality: 'Qualität', failed: 'Misslungene Probe', critical: 'Kritischer Erfolg', botch: 'Patzer', applications: 'Anwendungsgebiete',
    effect: 'Wirkung', rules: 'Regel', description: 'Beschreibung', note: 'Hinweis', advantage: 'Vorteil', disadvantage: 'Nachteil', stufe: 'Stufe',
    rw1: 'kurz', rw2: 'mittel', rw3: 'lang', ja: 'ja', nein: 'nein',
  },
  en: {
    probe: 'Check', ic: 'Improvement cost', merkmal: 'Property', traditionen: 'Tradition', aspekte: 'Aspect',
    castingTime: 'Casting time', aeCost: 'AE cost', kpCost: 'KP cost', range: 'Range', duration: 'Duration', target: 'Target category',
    cost: 'AP value', apValue: 'AP value', levels: 'Levels', prerequisites: 'Prerequisites', enc: 'Encumbrance', tools: 'Tools',
    kampftechnik: 'Combat technique', tp: 'DP', lw: 'Damage threshold', atpa: 'AT/PA mod', rw: 'Reach', rs: 'PRO', be: 'ENC', price: 'Price', weight: 'Weight', gruppe: 'Group',
    quality: 'Quality', failed: 'Failed check', critical: 'Critical success', botch: 'Botch', applications: 'Applications',
    effect: 'Effect', rules: 'Rules', description: 'Description', note: 'Note', advantage: 'Advantage', disadvantage: 'Disadvantage', stufe: 'Level',
    rw1: 'short', rw2: 'medium', rw3: 'long', ja: 'yes', nein: 'no',
  },
} as const;

const str = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined);
const sign = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Detailansicht für DSA5-Regeldaten aus Optolith. */
export function Dsa5RegelView({ data }: { data: Record<string, unknown> }) {
  const { locale } = useApp();
  const l = L[locale];
  const w = (data.werte ?? {}) as Werte;
  const texts = (data.text ?? {}) as { de?: Text; en?: Text };
  const tx: Text = { ...(texts.de ?? {}), ...(locale === 'en' ? (texts.en ?? {}) : {}) };

  const facts: [string, string][] = [];
  const add = (label: string, v: unknown) => {
    if (v === undefined || v === null || v === '') return;
    facts.push([label, Array.isArray(v) ? v.join(', ') : String(v)]);
  };
  add(l.probe, Array.isArray(w.probe) ? (w.probe as string[]).join('/') : undefined);
  add(l.ic, w.ic);
  add(l.merkmal, w.merkmal);
  add(l.traditionen, w.traditionen);
  add(l.aspekte, w.aspekte);
  for (const k of ['castingTime', 'aeCost', 'kpCost', 'range', 'duration', 'target'] as const) add(l[k], str(tx[k]));
  add(l.cost, Array.isArray(w.cost) ? (w.cost as unknown[]).join('/') : w.cost);
  add(l.levels, w.levels);
  add(l.enc, w.enc === 'true' ? l.ja : w.enc === 'false' ? l.nein : w.enc === 'maybe' ? '?' : undefined);
  add(l.tools, str(tx.tools));
  add(l.prerequisites, str(tx.prerequisites));

  const sp = w.special;
  if (sp) {
    add(l.kampftechnik, sp.kampftechnik);
    if (typeof sp.damageDiceNumber === 'number') {
      const flat = typeof sp.damageFlat === 'number' && sp.damageFlat !== 0 ? sign(sp.damageFlat) : '';
      add(l.tp, `${sp.damageDiceNumber}W${sp.damageDiceSides ?? 6}${flat}`);
    }
    add(l.lw, sp.damageThreshold);
    if (typeof sp.at === 'number' || typeof sp.pa === 'number') add(l.atpa, `${sign(Number(sp.at ?? 0))}/${sp.pa === undefined ? '–' : sign(Number(sp.pa))}`);
    if (typeof sp.reach === 'number') add(l.rw, l[`rw${sp.reach}` as 'rw1'] ?? sp.reach);
    add(l.rs, sp.protection);
    add(l.be, sp.encumbrance);
  }
  add(l.gruppe, w.gruppe);
  if (typeof w.price === 'number') add(l.price, `${w.price} S`);
  if (typeof w.weight === 'number') add(l.weight, `${w.weight} Stein`);

  const sections: [string, string][] = [];
  for (const k of ['effect', 'rules', 'description', 'quality', 'failed', 'critical', 'botch'] as const) {
    const v = str(tx[k]);
    if (v) sections.push([l[k], v]);
  }
  for (let i = 1; i <= 6; i++) {
    const v = str(tx[`level${i}`]);
    if (v) sections.push([`${str(tx.levelDescription) ?? l.stufe} ${i}`, v]);
  }
  const versions = Array.isArray(tx.versions) ? (tx.versions as Text[]) : tx.versions ? [tx.versions as Text] : [];
  for (const v of versions) {
    for (const k of ['note', 'advantage', 'disadvantage'] as const) {
      const s = str(v[k]);
      if (s) sections.push([l[k], s]);
    }
  }
  const applications = Array.isArray(tx.applications) ? (tx.applications as { name?: string }[]).map((a) => a.name).filter(Boolean) : [];

  return (
    <>
      {facts.length > 0 && (
        <dl className="facts">
          {facts.map(([k, v]) => (
            <Fragment key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </Fragment>
          ))}
        </dl>
      )}
      {applications.length > 0 && <p style={{ margin: 0 }}><strong>{l.applications}:</strong> {applications.join(', ')}</p>}
      {sections.map(([title, text], i) => (
        <section key={i}>
          <h3>{title}</h3>
          <RegelText text={text} />
        </section>
      ))}
    </>
  );
}
