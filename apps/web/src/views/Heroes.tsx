import { dnd2024, type dsa5, type SystemId } from '@wuerfelchronist/shared';
import { DndHeldEditor } from './DndHeld';
import { WuerfelKameraView } from './WuerfelKamera';
import { Fragment, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { useApp } from '../lib/app-context';
import { useLive } from '../lib/docs';
import { store, type LocalDoc, type LocalStore } from '../lib/store';
import { CloseIcon } from './ui';

type Held = dsa5.Dsa5Held;
interface HeldDoc {
  held: Held;
  importiertAm: string;
}

const L = {
  de: {
    titel: 'Helden', importieren: 'Aus Optolith importieren', leer: 'Noch keine Helden. Exportiere einen Helden in Optolith (Speichern unter … als .json) und importiere ihn hier.',
    offline: 'Der Import braucht eine Verbindung zum Server.', keinHeld: 'Diese Datei ist kein Optolith-Held.', fehler: 'Import fehlgeschlagen.',
    importiert: '„{name}“ importiert.', aktualisiert: '„{name}“ aktualisiert.', eigenschaften: 'Eigenschaften', abgeleitet: 'Basiswerte',
    talente: 'Talente', kampf: 'Kampftechniken', vorteile: 'Vorteile', nachteile: 'Nachteile', sf: 'Sonderfertigkeiten', zauber: 'Zauber',
    liturgien: 'Liturgien', tricks: 'Zaubertricks', segnungen: 'Segnungen', ausruestung: 'Ausrüstung', geld: 'Geld', persoenlich: 'Persönliches',
    probe: 'Probe', fw: 'FW', ktw: 'KtW', ap: 'AP', erfahrung: 'Erfahrungsgrad', entfernen: 'Entfernen', wirklich: 'Wirklich entfernen?', abbrechen: 'Abbrechen',
    speziesMod: 'inkl. Speziesmodifikator', dndNeu: '+ D&D-Held anlegen', dndName: 'Neuer Held',
    ddbLink: 'D&D-Beyond-Link (Charakter auf „Public“)', ddbImport: 'Aus D&D Beyond holen', ddbDatei: 'oder JSON-Datei von D&D Beyond',
    ddbPruefen: 'Bitte {werte} mit D&D Beyond vergleichen (wird aus Ausrüstung und Merkmalen berechnet).', rk: 'RK', tp: 'TP',
    'ddb.ungueltiger-link': 'Das ist kein D&D-Beyond-Charakterlink.', 'ddb.nicht-oeffentlich': 'Der Charakter ist nicht öffentlich. In D&D Beyond unter Home → Character Settings → Privacy auf „Public“ stellen.',
    'ddb.nicht-erreichbar': 'D&D Beyond ist vom Server aus gerade nicht erreichbar. Alternativ die JSON-Datei hochladen.', 'ddb.kein-charakter': 'Die Daten sehen nicht wie ein D&D-Beyond-Charakter aus.', nurGesteigert: 'Nur gesteigerte', alle: 'Alle', erschaffung: 'in Erschaffung', importiertAm: 'Importiert am {d}',
  },
  en: {
    titel: 'Heroes', importieren: 'Import from Optolith', leer: 'No heroes yet. Export a hero in Optolith (Save as … .json) and import it here.',
    offline: 'Importing needs a connection to the server.', keinHeld: 'This file is not an Optolith hero.', fehler: 'Import failed.',
    importiert: '"{name}" imported.', aktualisiert: '"{name}" updated.', eigenschaften: 'Attributes', abgeleitet: 'Derived values',
    talente: 'Skills', kampf: 'Combat techniques', vorteile: 'Advantages', nachteile: 'Disadvantages', sf: 'Special abilities', zauber: 'Spells',
    liturgien: 'Liturgical chants', tricks: 'Cantrips', segnungen: 'Blessings', ausruestung: 'Equipment', geld: 'Money', persoenlich: 'Personal data',
    probe: 'Check', fw: 'SR', ktw: 'CTR', ap: 'AP', erfahrung: 'Experience level', entfernen: 'Remove', wirklich: 'Really remove?', abbrechen: 'Cancel',
    speziesMod: 'incl. species modifier', dndNeu: '+ Add D&D hero', dndName: 'New hero',
    ddbLink: 'D&D Beyond link (character set to “Public”)', ddbImport: 'Fetch from D&D Beyond', ddbDatei: 'or JSON file from D&D Beyond',
    ddbPruefen: 'Please compare {werte} with D&D Beyond (calculated from equipment and features).', rk: 'AC', tp: 'HP',
    'ddb.ungueltiger-link': 'This is not a D&D Beyond character link.', 'ddb.nicht-oeffentlich': 'The character is not public. Set it to “Public” in D&D Beyond under Character Settings → Privacy.',
    'ddb.nicht-erreichbar': 'D&D Beyond cannot be reached from the server right now. Alternatively upload the JSON file.', 'ddb.kein-charakter': 'The data does not look like a D&D Beyond character.', nurGesteigert: 'Improved only', alle: 'All', erschaffung: 'in creation', importiertAm: 'Imported on {d}',
  },
};
type Lx = (typeof L)['de'];
const fmt = (s: string, p: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => p[k] ?? '');

const ABGELEITET: [keyof Held['abgeleitet'], string, string][] = [
  ['lep', 'LeP', 'LP'], ['asp', 'AsP', 'AE'], ['kap', 'KaP', 'KP'], ['sk', 'SK', 'SPI'], ['zk', 'ZK', 'TOU'],
  ['aw', 'AW', 'DO'], ['ini', 'INI', 'INI'], ['gs', 'GS', 'MOV'], ['schip', 'SchiP', 'FP'],
];

const TABS = {
  de: { helden: 'Helden', kamera: 'Würfelkamera', bereich: 'Helden und Würfel' },
  en: { helden: 'Heroes', kamera: 'Dice camera', bereich: 'Heroes and dice' },
};

/** Helden und Würfelkamera. Die Kameralaufzeit bleibt beim Wechsel des Reiters aktiv. */
export function HeroesView({ system }: { system: SystemId }) {
  return <SystemHelden key={system} system={system} />;
}

function SystemHelden({ system }: { system: SystemId }) {
  const [db] = useState(() => store);
  const { locale } = useApp();
  const t = TABS[locale];
  const [tab, setTab] = useState<'helden' | 'kamera'>('helden');
  return (
    <>
      <div role="tablist" aria-label={t.bereich} className="row" style={{ gap: 6 }}>
        {(['helden', 'kamera'] as const).map((x) => (
          <button key={x} type="button" role="tab" className="chip" aria-selected={tab === x} onClick={() => setTab(x)}>{t[x]}</button>
        ))}
      </div>
      {tab === 'helden' ? <HeldenListe db={db} system={system} /> : <WuerfelKameraView />}
    </>
  );
}

function HeldenListe({ db, system }: { db: LocalStore; system: SystemId }) {
  const { locale, online, t } = useApp();
  const l = L[locale];
  const [selected, setSelected] = useState<string | null>(null);
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Live aus dem lokalen Speicher: Änderungen (auch aus dem Abgleich) erscheinen sofort.
  const load = async () => {
    const list = (await db.docs.where('type').equals('held').toArray()).filter((d) => !d.deleted && d.system === system);
    list.sort((a, b) => String((a.data as unknown as HeldDoc).held.name).localeCompare(String((b.data as unknown as HeldDoc).held.name)));
    return list;
  };
  const docs = useLive(load, [db.name, system], [] as LocalDoc[]);
  // Ersten Helden vorauswählen. Eine gerade angelegte Auswahl nicht zurücksetzen, auch wenn sie
  // einen Moment später in der Liste erscheint.
  useEffect(() => {
    if (!selected && docs[0]) setSelected(docs[0].id);
  }, [docs, selected]);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || system !== 'dsa5') return;
    setMeldung(null);
    if (!online) return setMeldung({ ok: false, text: l.offline });
    setBusy(true);
    try {
      let raw: unknown;
      try {
        raw = JSON.parse(await file.text());
      } catch {
        return setMeldung({ ok: false, text: l.keinHeld });
      }
      const r = await api<{ held: Held }>('/api/heroes/optolith', { method: 'POST', body: raw, accountId: db.accountId });
      const existing = (await load()).find((d) => (d.data as unknown as HeldDoc).held.optolithId === r.held.optolithId);
      const id = existing?.id ?? `held:${crypto.randomUUID()}`;
      const data: HeldDoc = { held: r.held, importiertAm: new Date().toISOString() };
      await db.saveDoc({ id, type: 'held', system: 'dsa5', parentId: null, data: data as unknown as Record<string, unknown>, deleted: false });
      await load();
      setSelected(id);
      setMeldung({ ok: true, text: fmt(existing ? l.aktualisiert : l.importiert, { name: r.held.name }) });
    } catch (err) {
      setMeldung({ ok: false, text: err instanceof ApiError && err.status === 400 ? l.keinHeld : l.fehler });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (doc: LocalDoc) => {
    await db.saveDoc({ ...doc, deleted: true });
    const list = await load();
    setSelected(list[0]?.id ?? null);
  };

  const [ddbLink, setDdbLink] = useState('');
  const ddbSpeichern = async (r: { held: dnd2024.DndHeld; pruefen: ('rk' | 'tp')[] }) => {
    if (system !== 'dnd2024') return;
    const alle = await load();
    const existing = alle.find((d) => d.system === 'dnd2024' && r.held.dndbeyondId && (d.data as unknown as { held: dnd2024.DndHeld }).held.dndbeyondId === r.held.dndbeyondId);
    const id = existing?.id ?? `held:${crypto.randomUUID()}`;
    await db.saveDoc({ id, type: 'held', system: 'dnd2024', parentId: null, data: { held: r.held, importiertAm: new Date().toISOString() } as unknown as Record<string, unknown>, deleted: false });
    setSelected(id);
    const pruefen = r.pruefen.length ? ` ${fmt(l.ddbPruefen, { werte: r.pruefen.map((p) => l[p]).join(locale === 'de' ? ' und ' : ' and ') })}` : '';
    setMeldung({ ok: true, text: fmt(existing ? l.aktualisiert : l.importiert, { name: r.held.name }) + pruefen });
  };
  const ddbHolen = async () => {
    setMeldung(null);
    if (!online) return setMeldung({ ok: false, text: l.offline });
    setBusy(true);
    try {
      await ddbSpeichern(await api<{ held: dnd2024.DndHeld; pruefen: ('rk' | 'tp')[] }>('/api/heroes/dndbeyond', { method: 'POST', body: { link: ddbLink }, accountId: db.accountId }));
      setDdbLink('');
    } catch (err) {
      const key = `ddb.${err instanceof ApiError ? err.message : 'nicht-erreichbar'}` as keyof Lx;
      setMeldung({ ok: false, text: l[key] ?? l.fehler });
    } finally {
      setBusy(false);
    }
  };
  const ddbDatei = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMeldung(null);
    try {
      await ddbSpeichern(dnd2024.dndBeyondZuHeld(JSON.parse(await file.text())));
    } catch {
      setMeldung({ ok: false, text: l['ddb.kein-charakter'] });
    }
  };

  const dndAnlegen = async () => {
    if (system !== 'dnd2024') return;
    const id = `held:${crypto.randomUUID()}`;
    await db.saveDoc({ id, type: 'held', system: 'dnd2024', parentId: null, data: { held: dnd2024.neuerDndHeld(l.dndName) } as unknown as Record<string, unknown>, deleted: false });
    await load();
    setSelected(id);
  };

  const current = docs.find((d) => d.id === selected);
  return (
    <>
      <header className="page-header">
        <div className="page-heading-copy">
          <p className="eyebrow">{t(`system.${system}`)}</p>
          <h1>{l.titel}</h1>
        </div>
        {system === 'dsa5' ? <>
        <input ref={fileRef} type="file" accept=".json,application/json" className="sr-only" aria-label={l.importieren} onChange={(e) => void onFile(e)} />
        <button type="button" className="primary" disabled={busy} onClick={() => fileRef.current?.click()}>{l.importieren}</button>
        </> : <button type="button" onClick={() => void dndAnlegen()}>{l.dndNeu}</button>}
      </header>
      {system === 'dnd2024' && <form className="panel row" onSubmit={(e) => { e.preventDefault(); void ddbHolen(); }}>
        <label className="field" style={{ flex: '1 1 320px' }}>
          {l.ddbLink}
          <input value={ddbLink} onChange={(e) => setDdbLink(e.target.value)} placeholder="https://www.dndbeyond.com/characters/…" />
        </label>
        <button type="submit" style={{ alignSelf: 'flex-end' }} disabled={busy || !ddbLink.trim()}>{l.ddbImport}</button>
        <label className="field">
          {l.ddbDatei}
          <input type="file" accept=".json,application/json" onChange={(e) => void ddbDatei(e)} />
        </label>
      </form>}
      {meldung && <p className={meldung.ok ? 'ok' : 'warn'} role="status" style={{ margin: 0 }}>{meldung.text}</p>}
      {docs.length === 0 ? (
        <section className="panel muted">{system === 'dsa5' ? l.leer : locale === 'de' ? 'Noch keine D&D-Charaktere. Lege einen an oder importiere ihn aus D&D Beyond.' : 'No D&D characters yet. Create one or import it from D&D Beyond.'}</section>
      ) : (
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <ul className="panel hero-list" aria-label={l.titel}>
            {docs.map((d) => {
              const h = (d.data as unknown as HeldDoc).held;
              return (
                <li key={d.id}>
                  <button type="button" aria-pressed={d.id === selected} onClick={() => setSelected(d.id)}>
                    {h.avatar ? <img src={h.avatar} alt="" /> : <span className="avatar-leer" aria-hidden="true">{h.name.slice(0, 1)}</span>}
                    <span>
                      <strong>{h.name}</strong>
                      <span className="muted">{d.system === 'dnd2024'
                        ? [(h as unknown as dnd2024.DndHeld).spezies, ...(h as unknown as dnd2024.DndHeld).klassen.filter((k) => k.name).map((k) => `${k.name} ${k.stufe}`)].filter(Boolean).join(' · ')
                        : [h.spezies, h.profession].filter(Boolean).join(' · ')}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {current && (current.system === 'dnd2024'
            ? <DndHeldEditor key={current.id} id={current.id} onRemove={() => void remove(current)} />
            : <HeldBogen key={current.id} doc={current.data as unknown as HeldDoc} l={l} onRemove={() => void remove(current)} />)}
        </div>
      )}
    </>
  );
}

function HeldBogen({ doc, l, onRemove }: { doc: HeldDoc; l: Lx; onRemove(): void }) {
  const { locale } = useApp();
  const { held: h } = doc;
  const [alleKt, setAlleKt] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const probeText = (p: dsa5.Eigenschaft[]) => (p.length ? `${p.join('/')} (${p.map((e) => h.eigenschaften[e]).join('/')})` : '–');
  const gruppen = new Map<string, dsa5.HeldFertigkeit[]>();
  for (const t of h.talente) {
    const g = t.gruppe ?? '';
    gruppen.set(g, [...(gruppen.get(g) ?? []), t]);
  }
  const kt = alleKt ? h.kampftechniken : h.kampftechniken.filter((k) => k.ktw > 6);
  const akt = (list: dsa5.HeldAktivierbar[]) =>
    list.length === 0 ? '–' : list.map((a) => `${a.name}${a.stufe ? ` ${a.id === 'SA_29' && a.stufe === 4 ? (locale === 'de' ? 'MS' : 'NL') : dsa5Roman(a.stufe)}` : ''}${a.auswahl ? ` (${a.auswahl})` : ''}`).join(', ');
  const geld = [`${h.geld.dukaten} D`, `${h.geld.silber} S`, `${h.geld.heller} H`, `${h.geld.kreuzer} K`].join(' · ');

  return (
    <article className="panel held" style={{ flex: '1 1 560px', display: 'flex', flexDirection: 'column', gap: 18 }}>
      <header className="row" style={{ alignItems: 'flex-start' }}>
        {h.avatar && <img className="held-avatar" src={h.avatar} alt="" />}
        <div className="grow">
          <h2 style={{ margin: 0 }}>{h.name}</h2>
          <p style={{ margin: '4px 0' }}>{[h.spezies && h.variante ? `${h.spezies} (${h.variante})` : h.spezies, h.kultur, h.profession].filter(Boolean).join(' · ')}</p>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            {l.erfahrung}: {h.erfahrungsgrad?.name ?? '–'}{h.phase < 3 ? ` (${l.erschaffung})` : ''} · {h.apGesamt} {l.ap} · Optolith {h.optolithVersion ?? ''}
            <br />
            {fmt(l.importiertAm, { d: new Date(doc.importiertAm).toLocaleString(locale === 'de' ? 'de-DE' : 'en-GB') })}
          </p>
        </div>
        {confirm ? (
          <span className="row">
            <span>{l.wirklich}</span>
            <button type="button" className="primary" onClick={onRemove}>{l.entfernen}</button>
            <button type="button" aria-label={l.abbrechen} onClick={() => setConfirm(false)}><CloseIcon /></button>
          </span>
        ) : (
          <button type="button" onClick={() => setConfirm(true)}>{l.entfernen}</button>
        )}
      </header>

      <section>
        <h3>{l.eigenschaften}</h3>
        <div className="werte-grid">
          {(Object.keys(h.eigenschaften) as dsa5.Eigenschaft[]).map((e) => (
            <div key={e} title={h.speziesModifikator[e] ? `${l.speziesMod} ${h.speziesModifikator[e]! > 0 ? '+' : ''}${h.speziesModifikator[e]}` : undefined}>
              <span className="label">{e}{h.speziesModifikator[e] ? '*' : ''}</span>
              <strong>{h.eigenschaften[e]}</strong>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h3>{l.abgeleitet}</h3>
        <div className="werte-grid">
          {ABGELEITET.filter(([k]) => h.abgeleitet[k] !== null).map(([k, de, en]) => (
            <div key={k}>
              <span className="label">{locale === 'de' ? de : en}</span>
              <strong>{h.abgeleitet[k]}</strong>
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="row">
          <h3 className="grow">{l.kampf}</h3>
          <div role="group" className="row" style={{ gap: 6 }}>
            <button type="button" className="chip" aria-pressed={!alleKt} onClick={() => setAlleKt(false)}>{l.nurGesteigert}</button>
            <button type="button" className="chip" aria-pressed={alleKt} onClick={() => setAlleKt(true)}>{l.alle}</button>
          </div>
        </div>
        <table className="kompakt">
          <thead><tr><th>{l.kampf}</th><th>{l.ktw}</th><th>AT</th><th>PA</th><th>FK</th></tr></thead>
          <tbody>
            {kt.map((k) => (
              <tr key={k.id}><td>{k.name}</td><td>{k.ktw}</td><td>{k.at ?? '–'}</td><td>{k.pa ?? '–'}</td><td>{k.fk ?? '–'}</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h3>{l.talente}</h3>
        <div className="talent-spalten">
          {[...gruppen].map(([g, list]) => (
            <table key={g} className="kompakt">
              <thead><tr><th>{g}</th><th>{l.probe}</th><th>{l.fw}</th></tr></thead>
              <tbody>
                {list.map((t) => (
                  <tr key={t.id} className={t.fw === 0 ? 'muted' : undefined}><td>{t.name}</td><td>{probeText(t.probe)}</td><td><strong>{t.fw}</strong></td></tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
      </section>

      {(h.zauber.length > 0 || h.liturgien.length > 0) && (
        <section>
          {[[l.zauber, h.zauber], [l.liturgien, h.liturgien]].filter(([, list]) => (list as dsa5.HeldFertigkeit[]).length > 0).map(([titel, list]) => (
            <table key={titel as string} className="kompakt">
              <thead><tr><th>{titel as string}</th><th>{l.probe}</th><th>{l.fw}</th></tr></thead>
              <tbody>
                {(list as dsa5.HeldFertigkeit[]).map((s) => <tr key={s.id}><td>{s.name}</td><td>{probeText(s.probe)}</td><td><strong>{s.fw}</strong></td></tr>)}
              </tbody>
            </table>
          ))}
        </section>
      )}

      <dl className="facts">
        {h.traditionMagie && <><dt>Tradition</dt><dd>{h.traditionMagie.name}</dd></>}
        {h.traditionGeweiht && <><dt>Tradition</dt><dd>{h.traditionGeweiht.name}</dd></>}
        <dt>{l.vorteile}</dt><dd>{akt(h.vorteile)}</dd>
        <dt>{l.nachteile}</dt><dd>{akt(h.nachteile)}</dd>
        <dt>{l.sf}</dt><dd>{akt(h.sonderfertigkeiten)}</dd>
        {h.zaubertricks.length > 0 && <><dt>{l.tricks}</dt><dd>{h.zaubertricks.join(', ')}</dd></>}
        {h.segnungen.length > 0 && <><dt>{l.segnungen}</dt><dd>{h.segnungen.join(', ')}</dd></>}
        <dt>{l.ausruestung}</dt>
        <dd>
          {h.ausruestung.length === 0
            ? '–'
            : h.ausruestung.map((g) => `${g.anzahl > 1 ? `${g.anzahl}× ` : ''}${g.name}${g.waffe?.tp ? ` (TP ${g.waffe.tp})` : ''}${g.ruestung?.rs !== undefined ? ` (RS ${g.ruestung.rs}/BE ${g.ruestung.be ?? 0})` : ''}`).join(', ')}
        </dd>
        <dt>{l.geld}</dt><dd>{geld}</dd>
      </dl>

      {Object.keys(h.persoenlich).length > 0 && (
        <details>
          <summary>{l.persoenlich}</summary>
          <dl className="facts" style={{ marginTop: 8 }}>
            {Object.entries(h.persoenlich).map(([k, v]) => (
              <Fragment key={k}>
                <dt>{PERS[k]?.[locale] ?? k}</dt>
                <dd>{v}</dd>
              </Fragment>
            ))}
          </dl>
        </details>
      )}
    </article>
  );
}

const PERS: Record<string, { de: string; en: string }> = {
  family: { de: 'Familie', en: 'Family' }, placeofbirth: { de: 'Geburtsort', en: 'Place of birth' }, dateofbirth: { de: 'Geburtsdatum', en: 'Date of birth' },
  age: { de: 'Alter', en: 'Age' }, haircolor: { de: 'Haarfarbe', en: 'Hair color' }, eyecolor: { de: 'Augenfarbe', en: 'Eye color' },
  size: { de: 'Größe', en: 'Size' }, weight: { de: 'Gewicht', en: 'Weight' }, title: { de: 'Titel', en: 'Title' },
  socialstatus: { de: 'Sozialstatus', en: 'Social status' }, characteristics: { de: 'Charakteristika', en: 'Characteristics' },
  otherinfo: { de: 'Sonstiges', en: 'Other' }, cultureAreaKnowledge: { de: 'Ortskenntnis', en: 'Area knowledge' },
};

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const dsa5Roman = (n: number) => ROMAN[n] ?? String(n);
