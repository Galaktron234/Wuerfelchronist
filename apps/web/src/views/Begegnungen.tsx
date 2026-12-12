import { Begegnung, dnd2024, type Abenteuer, type dsa5, type LibraryEntry } from '@wuerfelchronist/shared';
import { useMemo, useState } from 'react';
import { useApp } from '../lib/app-context';
import { newId, removeDoc, saveData, useAutosave, useDoc, useDocs, useLive, type Doc } from '../lib/docs';
import { SelectionError, SelectionPending, useViewSelection, ViewLoading } from '../lib/view-state';
import { gegnerAusBegegnung, heldenKaempfer, kampfStarten, sitzungStarten, useAktiveSitzung } from '../lib/kampf';
import { store } from '../lib/store';
import { useSzenen } from './Abenteuer';
import { GegnerKartenDruck } from './Druck';
import { GegnerAuswahl, GegnerWerte } from './GegnerAuswahl';
import { CloseIcon, ConfirmButton, Field, fmt, Section, TextBlock, useT } from './ui';

const L = {
  de: {
    titel: 'Begegnungen', karten: 'Gegnerkarten drucken …', keinAbenteuer: 'Wähle zuerst ein Abenteuer (Bereich Abenteuer).', anlegen: '+ Begegnung anlegen', neue: 'Neue Begegnung',
    leer: 'Noch keine Begegnung. Lege eine an und stelle Gegner aus der Bibliothek zusammen.', name: 'Name', szene: 'Szene', keineSzene: 'ohne Szene',
    gegner: 'Gegner', gegnerHinzu: 'Gegner aus der Bibliothek', anzahl: 'Anzahl', taktik: 'Taktik und Notizen', loeschen: 'Löschen', wirklich: 'Wirklich?',
    bewertung: 'Einschätzung', starten: 'Kampf am Spieltisch starten', fortsetzen: 'Laufenden Kampf öffnen', gespeichert: 'Automatisch gespeichert', speichert: 'Speichert …',
    keineStufen: 'Trage die Stufen der Gruppe im Abenteuer unter Einstellungen ein, dann berechnet die App die Schwierigkeit.',
    gegnerEp: 'EP der Gegner', budget: 'EP-Budget der Gruppe', low: 'niedrig', moderate: 'mittel', high: 'hoch', einstufung: 'Schwierigkeit',
    'keine-gegner': 'keine Gegner', 'ueber-hoch': 'über hoch (tödlich möglich)', ohneEp: '{n} Gegner ohne EP-Wert werden nicht mitgezählt.',
    dsaHinweis: 'DSA5 hat keine offizielle Formel für die Schwierigkeit. Die Tabelle stellt die Werte von Gegnern und Helden gegenüber.',
    seite: 'Seite', helden: 'Helden', lep: 'LeP', at: 'AT', pa: 'PA/AW', rs: 'RS', ini: 'INI', summe: 'Summe LeP', keineHelden: 'Keine Helden im Abenteuer hinterlegt.',
    entfernen: 'Entfernen', quelle: 'Quelle',
  },
  en: {
    titel: 'Encounters', karten: 'Print enemy cards …', keinAbenteuer: 'Choose an adventure first (Adventure area).', anlegen: '+ Add encounter', neue: 'New encounter',
    leer: 'No encounter yet. Create one and add enemies from the library.', name: 'Name', szene: 'Scene', keineSzene: 'no scene',
    gegner: 'Enemies', gegnerHinzu: 'Enemy from the library', anzahl: 'Count', taktik: 'Tactics and notes', loeschen: 'Delete', wirklich: 'Really?',
    bewertung: 'Assessment', starten: 'Start combat at the table', fortsetzen: 'Open current combat', gespeichert: 'Saved automatically', speichert: 'Saving …',
    keineStufen: 'Enter the party levels in the adventure settings and the app calculates the difficulty.',
    gegnerEp: 'Enemy XP', budget: 'Party XP budget', low: 'low', moderate: 'moderate', high: 'high', einstufung: 'Difficulty',
    'keine-gegner': 'no enemies', 'ueber-hoch': 'above high (may be deadly)', ohneEp: '{n} enemies without XP are not counted.',
    dsaHinweis: 'DSA5 has no official difficulty formula. The table compares the values of enemies and heroes.',
    seite: 'Side', helden: 'Heroes', lep: 'LP', at: 'AT', pa: 'PA/DO', rs: 'PRO', ini: 'INI', summe: 'Total LP', keineHelden: 'No heroes set for this adventure.',
    entfernen: 'Remove', quelle: 'Source',
  },
};
type Lx = (typeof L)['de'];

export function BegegnungenView() {
  const l = useT(L);
  const { abenteuerId } = useApp();
  const abenteuer = useDoc<Abenteuer>(abenteuerId);
  const begegnungen = useDocs<Begegnung>('begegnung', abenteuerId ?? '__keins__');
  const { aktuell, warten, waehle: setSel, neu, busy, fehler } = useViewSelection(begegnungen);
  const [druck, setDruck] = useState(false);
  if (abenteuerId && abenteuer === undefined) return <ViewLoading title={l.titel} />;
  if (!abenteuer) return <><header className="page-header"><div className="page-heading-copy"><h1>{l.titel}</h1></div></header><p className="panel muted">{l.keinAbenteuer}</p></>;
  const anlegen = async () => {
    const id = newId('begegnung');
    await neu(id, () => saveData('begegnung', id, abenteuer.id, abenteuer.data.system, Begegnung.parse({ name: l.neue })));
  };
  return (
    <>
      <header className="page-header">
        <div className="page-heading-copy">
          <p className="eyebrow">{abenteuer.data.name}</p>
          <h1>{l.titel}</h1>
        </div>
        <button type="button" onClick={() => setDruck(true)} disabled={begegnungen.length === 0}>{l.karten}</button>
      </header>
      {druck && <GegnerKartenDruck abenteuer={abenteuer} onClose={() => setDruck(false)} />}
      <div className="arbeit">
        <nav className="panel seiten-liste" aria-label={l.titel}>
          <ul>
            {begegnungen.map((b) => (
              <li key={b.id}>
                <button type="button" disabled={busy} aria-current={b.id === aktuell?.id ? 'true' : undefined} onClick={() => setSel(b.id)}>{b.data.name}</button>
              </li>
            ))}
          </ul>
          <button type="button" className="add" disabled={busy} onClick={() => void anlegen()}>{l.anlegen}</button>
          {fehler && <SelectionError />}
        </nav>
        {warten ? <SelectionPending busy={busy} /> : aktuell ? <BegegnungEditor key={aktuell.id} begegnung={aktuell} abenteuer={abenteuer} l={l} /> : <p className="panel muted grow">{l.leer}</p>}
      </div>
    </>
  );
}

function BegegnungEditor({ begegnung, abenteuer, l }: { begegnung: Doc<Begegnung>; abenteuer: Doc<Abenteuer>; l: Lx }) {
  const { go, locale } = useApp();
  const [edit, setEdit] = useState<number | null>(null);
  const [problem, setProblem] = useState('');
  const [d, change, dirty, flush] = useAutosave(begegnung);
  const szenen = useSzenen(abenteuer.id);
  const sitzung = useAktiveSitzung(abenteuer.id);
  const ids = d?.gegner.map((g) => g.libraryId) ?? [];
  const eintraege = useLive(
    async () => new Map((await store.library.bulkGet(ids)).filter(Boolean).map((e) => [e!.id, e!.entry] as const)),
    [ids.join(',')],
    new Map<string, LibraryEntry>(),
  );
  // Stufen der zugeordneten D&D-Helden haben Vorrang vor den von Hand eingetragenen Gruppenstufen.
  const heldenStufen = useLive(
    async () => (await store.docs.bulkGet(abenteuer.data.heldIds)).filter((x) => x && !x.deleted && x.system === 'dnd2024').map((x) => dnd2024.gesamtStufe((x!.data as unknown as { held: dnd2024.DndHeld }).held)),
    [abenteuer.data.heldIds.join(',')],
    [] as number[],
  );
  if (!d) return null;
  const set = <K extends keyof Begegnung>(k: K, v: Begegnung[K]) => change((x) => ({ ...x, [k]: v }));
  const gegnerHinzu = (e: LibraryEntry, werte?: dsa5.Dsa5Kreatur) => {
    const vorhanden = !werte && d.gegner.find(g => !g.werte && g.libraryId === e.id);
    set('gegner', vorhanden ? d.gegner.map(g => g === vorhanden ? { ...g, anzahl: g.anzahl + 1 } : g)
      : [...d.gegner, { libraryId: e.id, name: e.name, anzahl: 1, werte }]);
    setProblem('');
  };
  const gegner = edit === null ? null : d.gegner[edit];
  const quelle = gegner && eintraege.get(gegner.libraryId);
  const starten = async () => {
    const db = store;
    if (sitzung?.data.kampf) { go('spieltisch'); return; }
    let gegner;
    try { await flush(); gegner = await gegnerAusBegegnung(d, db); }
    catch (error) { setProblem(error instanceof Error ? error.message : String(error)); return; }
    const sitzungId = sitzung?.id ?? (await sitzungStarten(abenteuer, d.szeneId ?? szenen[0]?.id ?? null, db));
    const kaempfer = [...(await heldenKaempfer(abenteuer.data, db)), ...gegner];
    await kampfStarten(sitzungId, kaempfer, begegnung.id, d.name, db);
    go('spieltisch');
  };

  return (
    <div className="editor">
      <article className="panel editor-main">
        <div className="row">
          <Field label={l.name} value={d.name} onChange={(v) => set('name', v)} width={320} />
          <label className="field">
            {l.szene}
            <select value={d.szeneId ?? ''} onChange={(e) => set('szeneId', e.target.value || null)}>
              <option value="">{l.keineSzene}</option>
              {szenen.map((s, i) => <option key={s.id} value={s.id}>{i + 1} · {s.data.titel}</option>)}
            </select>
          </label>
          <span className="muted grow" style={{ textAlign: 'right', fontSize: 13 }}>{dirty ? l.speichert : l.gespeichert}</span>
        </div>
        <Section title={l.gegner}>
          <ul className="proben-liste">
            {d.gegner.map((g, index) => (
              <li className="gegner-zeile" key={index}>
                <span className="grow">
                  <strong>{g.name}</strong>
                  {eintraege.get(g.libraryId)?.source && <span className="muted"> · {eintraege.get(g.libraryId)!.source!.title}</span>}
                </span>
                <label className="inline-field">
                  {l.anzahl}
                  <input type="number" min={1} value={g.anzahl} aria-label={`${g.name} ${l.anzahl}`}
                    onChange={(e) => set('gegner', d.gegner.map((x) => (x === g ? { ...x, anzahl: Math.max(1, Math.trunc(Number(e.target.value) || 1)) } : x)))} />
                </label>
                {abenteuer.data.system === 'dsa5' && eintraege.has(g.libraryId) && <button type="button" disabled={edit !== null}
                  onClick={() => setEdit(index)}>{locale === 'de' ? 'Werte' : 'Stats'}</button>}
                <button type="button" disabled={edit !== null} aria-label={`${g.name} ${l.entfernen}`} onClick={() => { set('gegner', d.gegner.filter(x => x !== g)); setProblem(''); }}><CloseIcon /></button>
              </li>
            ))}
          </ul>
          {gegner && quelle ? <GegnerWerte key={gegner.libraryId} bearbeiten entry={{ ...quelle, name: gegner.name, data: gegner.werte ? { ...gegner.werte, notizen: quelle.data.notizen } : quelle.data }}
            onCancel={() => setEdit(null)} onPick={(e, werte) => {
              set('gegner', d.gegner.map(g => g === gegner ? { ...g, name: e.name, werte } : g));
              setEdit(null);
              setProblem('');
            }} /> : <GegnerAuswahl system={abenteuer.data.system} label={l.gegnerHinzu} onPick={gegnerHinzu} />}
          {problem && <p className="error" role="alert">{locale === 'de' ? 'Gegner vor dem Kampf prüfen' : 'Check enemies before combat'} · {problem}</p>}
        </Section>
        <TextBlock label={l.taktik} value={d.taktik} onChange={(v) => set('taktik', v)} />
        <div className="row">
          <button type="button" className="primary" disabled={(d.gegner.length === 0 || edit !== null) && !sitzung?.data.kampf} onClick={() => void starten()}>{sitzung?.data.kampf ? l.fortsetzen : l.starten}</button>
          <span className="grow" />
          <ConfirmButton label={l.loeschen} confirm={l.wirklich} onConfirm={() => void removeDoc(begegnung.id)} />
        </div>
      </article>
      <aside className="editor-side">
        <section className="panel">
          <Section title={l.bewertung}>
            {abenteuer.data.system === 'dnd2024' ? (
              <DndBewertung begegnung={d} eintraege={eintraege} stufen={heldenStufen.length > 0 ? heldenStufen : abenteuer.data.gruppenstufen} l={l} />
            ) : (
              <DsaVergleich begegnung={d} eintraege={eintraege} abenteuer={abenteuer.data} l={l} />
            )}
          </Section>
        </section>
      </aside>
    </div>
  );
}

function DndBewertung({ begegnung, eintraege, stufen, l }: { begegnung: Begegnung; eintraege: Map<string, LibraryEntry>; stufen: number[]; l: Lx }) {
  const xp: number[] = [];
  let ohne = 0;
  for (const g of begegnung.gegner) {
    const m = eintraege.get(g.libraryId)?.data as unknown as dnd2024.DndMonster | undefined;
    for (let i = 0; i < g.anzahl; i++) {
      if (m?.xp != null) xp.push(m.xp);
      else ohne++;
    }
  }
  if (stufen.length === 0) return <p className="muted" style={{ margin: 0 }}>{l.keineStufen}</p>;
  const r = dnd2024.rateEncounter(stufen, xp);
  return (
    <dl className="facts">
      <dt>{l.gegnerEp}</dt><dd>{r.gegnerXp.toLocaleString()}</dd>
      <dt>{l.budget}</dt>
      <dd>{l.low} {r.budget.low.toLocaleString()} · {l.moderate} {r.budget.moderate.toLocaleString()} · {l.high} {r.budget.high.toLocaleString()}</dd>
      <dt>{l.einstufung}</dt><dd><strong className={r.einstufung === 'ueber-hoch' ? 'warn-text' : undefined}>{l[r.einstufung]}</strong></dd>
      {ohne > 0 && <><dt /><dd className="muted">{fmt(l.ohneEp, { n: ohne })}</dd></>}
      <dt /><dd className="muted">Dungeon Master's Guide 2024, XP Budget per Character</dd>
    </dl>
  );
}

function DsaVergleich({ begegnung, eintraege, abenteuer, l }: { begegnung: Begegnung; eintraege: Map<string, LibraryEntry>; abenteuer: Abenteuer; l: Lx }) {
  const helden = useLive(
    async () => (await store.docs.bulkGet(abenteuer.heldIds)).filter((d) => d && !d.deleted).map((d) => (d!.data as unknown as { held: dsa5.Dsa5Held }).held),
    [abenteuer.heldIds.join(',')],
    [] as dsa5.Dsa5Held[],
  );
  const gegnerZeilen = useMemo(
    () =>
      begegnung.gegner.map((g) => {
        const k = g.werte ?? eintraege.get(g.libraryId)?.data as unknown as dsa5.Dsa5Kreatur | undefined;
        const at = Math.max(...(k?.angriffe ?? []).map((a) => a.at ?? a.fk ?? 0), 0);
        const pa = Math.max(...(k?.angriffe ?? []).map((a) => a.pa ?? 0), k?.vw ?? 0, k?.aw ?? 0, 0);
        return { name: `${g.anzahl}× ${g.name}`, lep: (k?.lep ?? 0) * g.anzahl, lepEinzel: k?.lep ?? null, at: at || null, pa: pa || null, rs: k?.rs ?? null, ini: k?.ini ?? null };
      }),
    [begegnung, eintraege],
  );
  const heldZeilen = helden.map((h) => {
    const at = Math.max(...h.kampftechniken.map((k) => k.at ?? k.fk ?? 0));
    const pa = Math.max(...h.kampftechniken.map((k) => k.pa ?? 0));
    const rs = Math.max(0, ...h.ausruestung.map((g) => g.ruestung?.rs ?? 0));
    return { name: h.name, lep: h.abgeleitet.lep, at, pa: `${pa}/${h.abgeleitet.aw}`, rs, ini: String(h.abgeleitet.ini) };
  });
  const summeG = gegnerZeilen.reduce((s, z) => s + z.lep, 0);
  const summeH = heldZeilen.reduce((s, z) => s + z.lep, 0);
  return (
    <>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>{l.dsaHinweis}</p>
      <table className="kompakt">
        <thead><tr><th>{l.gegner}</th><th>{l.lep}</th><th>{l.at}</th><th>{l.pa}</th><th>{l.rs}</th><th>{l.ini}</th></tr></thead>
        <tbody>
          {gegnerZeilen.map((z, i) => <tr key={i}><td>{z.name}</td><td>{z.lepEinzel ?? '–'}</td><td>{z.at ?? '–'}</td><td>{z.pa ?? '–'}</td><td>{z.rs ?? '–'}</td><td>{z.ini ?? '–'}</td></tr>)}
          <tr><td><strong>{l.summe}</strong></td><td><strong>{summeG}</strong></td><td colSpan={4} /></tr>
        </tbody>
      </table>
      {heldZeilen.length === 0 ? (
        <p className="muted">{l.keineHelden}</p>
      ) : (
        <table className="kompakt" style={{ marginTop: 12 }}>
          <thead><tr><th>{l.helden}</th><th>{l.lep}</th><th>{l.at}</th><th>{l.pa}</th><th>{l.rs}</th><th>{l.ini}</th></tr></thead>
          <tbody>
            {heldZeilen.map((z) => <tr key={z.name}><td>{z.name}</td><td>{z.lep}</td><td>{z.at}</td><td>{z.pa}</td><td>{z.rs}</td><td>{z.ini}</td></tr>)}
            <tr><td><strong>{l.summe}</strong></td><td><strong>{summeH}</strong></td><td colSpan={4} /></tr>
          </tbody>
        </table>
      )}
    </>
  );
}

