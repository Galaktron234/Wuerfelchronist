import { Sitzung, sprecherName, type Abenteuer, type Kampagne, type Logbuch as LogbuchT } from '@wuerfelchronist/shared';
import { useMemo, useState } from 'react';
import { useApp } from '../lib/app-context';
import { useAutosave, useDoc, useDocs, useLive, type Doc } from '../lib/docs';
import { useDraft, useDraftSubmit } from '../lib/drafts';
import { SelectionPending, useViewSelection, useViewTab, ViewLoading } from '../lib/view-state';
import { store } from '../lib/store';
import { Aufnahmen } from './Aufnahme';
import { ConfirmButton, Field, fmt, LiveInput, Section, TextBlock, useT } from './ui';
import { removeDoc } from '../lib/docs';
import { DruckRahmen } from './Druck';

const L = {
  de: {
    titel: 'Logbuch', keinAbenteuer: 'Wähle zuerst ein Abenteuer (Bereich Abenteuer).', leer: 'Noch kein Spielabend. Starte einen am Spieltisch; danach stellst du hier das Logbuch zusammen.',
    laeuft: 'läuft', abgeschlossen: 'abgeschlossen', offen: 'zu bearbeiten', chronik: 'Kampagnen-Chronik', sitzungen: 'Spielabende', filter: 'Filtern (NSC, Ort, Quest …)',
    laeuftHinweis: 'Dieser Spielabend läuft noch. Das Logbuch füllst du nach dem Ende; bis dahin merkt sich die App still, was passiert.',
    sitzungTitel: 'Titel des Spielabends', zeitleiste: 'Zeitleiste', zusammenfassung: 'Zusammenfassung', belohnungen: 'Vergebene Belohnungen', faeden: 'Offene Fäden für nächstes Mal',
    fadenHinzu: 'Faden hinzufügen', eintragHinzu: 'Eintrag hinzufügen', abschliessen: 'Logbuch abschließen', wiederOeffnen: 'Wieder bearbeiten', loeschen: 'Spielabend löschen', wirklich: 'Wirklich?',
    gespeichert: 'Automatisch gespeichert', speichert: 'Speichert …', entfernen: 'Entfernen', keineEintraege: 'Keine Ereignisse aufgezeichnet.', transkript: 'Transkript',
    szene: 'Szene', probe: 'Probe', wurf: 'Würfelwurf', 'kampf-start': 'Kampf', 'kampf-ende': 'Kampfende', schaden: 'Treffer', notiz: 'Notiz', entscheid: 'SL-Entscheid', quest: 'Quest', belohnung: 'Belohnung', aufnahme: 'Aufnahme',
    dauer: '{von} bis {bis}', keineTreffer: 'Nichts gefunden.', sprecherN: 'Sprecher {n}', sprecherTitel: 'Wer ist wer?', sprecherHinweis: 'Die Stimmen sind anonym erkannt. Gib jeder Kennung einen Namen oder Charakter; einzelne Zeilen kannst du unten umstellen.', unbekannt: '–', sprecherFuer: 'Sprecher für {zeit}', textFuer: 'Text {zeit}', nameFuer: 'Name für {kennung}', drucken: 'Chronik drucken …', abendDrucken: 'Diesen Spielabend drucken …', erledigt: 'erledigt',
    beschreibung: 'Fasse deine Spielabende zusammen und halte offene Fäden fest.', aufnahmen: 'Aufnahmen und Transkription', fadenOffen: 'offen',
  },
  en: {
    titel: 'Logbook', keinAbenteuer: 'Choose an adventure first (Adventure area).', leer: 'No session yet. Start one at the game table; afterwards you compile the logbook here.',
    laeuft: 'running', abgeschlossen: 'finished', offen: 'to edit', chronik: 'Campaign chronicle', sitzungen: 'Sessions', filter: 'Filter (NPC, place, quest …)',
    laeuftHinweis: 'This session is still running. You fill the logbook after it ends; until then the app quietly records what happens.',
    sitzungTitel: 'Session title', zeitleiste: 'Timeline', zusammenfassung: 'Summary', belohnungen: 'Rewards given', faeden: 'Open threads for next time',
    fadenHinzu: 'Add thread', eintragHinzu: 'Add entry', abschliessen: 'Finish logbook', wiederOeffnen: 'Edit again', loeschen: 'Delete session', wirklich: 'Really?',
    gespeichert: 'Saved automatically', speichert: 'Saving …', entfernen: 'Remove', keineEintraege: 'No events recorded.', transkript: 'Transcript',
    szene: 'Scene', probe: 'Check', wurf: 'Dice roll', 'kampf-start': 'Combat', 'kampf-ende': 'Combat end', schaden: 'Hit', notiz: 'Note', entscheid: 'GM ruling', quest: 'Quest', belohnung: 'Reward', aufnahme: 'Recording',
    dauer: '{von} to {bis}', keineTreffer: 'Nothing found.', sprecherN: 'Speaker {n}', sprecherTitel: 'Who is who?', sprecherHinweis: 'Voices were detected anonymously. Give each label a name or character; you can change single lines below.', unbekannt: '–', sprecherFuer: 'Speaker for {zeit}', textFuer: 'Text {zeit}', nameFuer: 'Name for {kennung}', drucken: 'Print chronicle …', abendDrucken: 'Print this session …', erledigt: 'done',
    beschreibung: 'Summarise your sessions and keep track of unfinished threads.', aufnahmen: 'Recordings and transcription', fadenOffen: 'open',
  },
};
type Lx = (typeof L)['de'];

const LEER: LogbuchT = { zusammenfassung: '', belohnungen: '', offeneFaeden: [], transkript: null, abgeschlossen: false };
/** Ältere Sitzungen ohne Logbuch-Feld vervollständigen. */
export const normalisiere = (s: Sitzung): Sitzung => ({ ...s, logbuch: s.logbuch ?? LEER, ereignisse: s.ereignisse ?? [] });

export function LogbuchView() {
  const l = useT(L);
  const { abenteuerId } = useApp();
  const abenteuer = useDoc<Abenteuer>(abenteuerId);
  const [tab, setTab] = useViewTab('sitzungen', ['sitzungen', 'chronik']);
  const chronik = tab === 'chronik';
  const [druck, setDruck] = useState(false);
  if (abenteuerId && abenteuer === undefined) return <ViewLoading title={l.titel} />;
  if (!abenteuer) return <><header className="page-header"><h1>{l.titel}</h1></header><p className="panel muted">{l.keinAbenteuer}</p></>;
  return (
    <>
      <header className="page-header no-print">
        <div className="page-heading-copy">
          <p className="eyebrow">{abenteuer.data.name}</p>
          <h1>{l.titel}</h1>
          <p className="muted">{l.beschreibung}</p>
        </div>
        <div className="page-actions">
          <button type="button" className="quiet-action" onClick={() => setDruck(true)}>{l.drucken}</button>
        </div>
      </header>
      <div role="tablist" aria-label={l.titel} className="row journal-tabs no-print">
        <button type="button" role="tab" className="chip" aria-selected={!chronik} onClick={() => setTab('sitzungen')}>{l.sitzungen}</button>
        <button type="button" role="tab" className="chip" aria-selected={chronik} onClick={() => setTab('chronik')}>{l.chronik}</button>
      </div>
      {druck && <ChronikDruck abenteuer={abenteuer} l={l} onClose={() => setDruck(false)} />}
      {chronik ? <Chronik abenteuer={abenteuer} l={l} /> : <Sitzungen abenteuer={abenteuer} l={l} />}
    </>
  );
}

const zeit = (iso: string, locale: string) => new Date(iso).toLocaleTimeString(locale === 'de' ? 'de-DE' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
const datum = (iso: string, locale: string) => new Date(iso).toLocaleDateString(locale === 'de' ? 'de-DE' : 'en-GB', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });

function useSitzungen(abenteuerId: string): Doc<Sitzung>[] {
  const list = useDocs<Sitzung>('sitzung', abenteuerId);
  return useMemo(() => [...list].sort((a, b) => b.data.start.localeCompare(a.data.start)), [list]);
}

function Sitzungen({ abenteuer, l }: { abenteuer: Doc<Abenteuer>; l: Lx }) {
  const { locale } = useApp();
  const sitzungen = useSitzungen(abenteuer.id);
  const { aktuell, warten, waehle } = useViewSelection(sitzungen);
  if (sitzungen.length === 0) return <p className="panel muted">{l.leer}</p>;
  return (
    <div className="arbeit journal-layout">
      <nav className="panel seiten-liste no-print" aria-label={l.sitzungen}>
        <ul>
          {sitzungen.map((s) => {
            const lb = s.data.logbuch ?? LEER;
            const status = !s.data.ende ? l.laeuft : lb.abgeschlossen ? l.abgeschlossen : l.offen;
            return (
              <li key={s.id}>
                <button type="button" aria-current={s.id === aktuell?.id ? 'true' : undefined} onClick={() => waehle(s.id)}>
                  {s.data.titel || datum(s.data.start, locale)} <span className="muted">· {status}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
      {aktuell && <SitzungEditor key={aktuell.id} sitzung={aktuell} l={l} />}
      {warten && <SelectionPending />}
    </div>
  );
}

function SitzungEditor({ sitzung, l }: { sitzung: Doc<Sitzung>; l: Lx }) {
  const { locale } = useApp();
  const [roh, change, dirty, flush] = useAutosave(sitzung);
  const [transcribing, setTranscribing] = useState(false);
  const [neuText, setNeuText, clearNeuText] = useDraft(`${sitzung.id}/logbuch/eintrag`);
  const notizSubmit = useDraftSubmit();
  const [druck, setDruck] = useState(false);
  if (!roh) return null;
  const d = normalisiere(roh);
  const lb = d.logbuch;
  const setLb = (fn: (x: LogbuchT) => LogbuchT) => change((x) => ({ ...x, logbuch: fn(normalisiere(x).logbuch) }));
  const laeuft = !d.ende;
  const gesperrt = lb.abgeschlossen;
  const eintragen = async () => {
    const text = neuText.trim();
    if (!text) return;
    const db = store;
    await flush();
    await db.updateDoc(sitzung.id, (data) => {
      const current = normalisiere(data as unknown as Sitzung);
      return { ...data, ereignisse: [...current.ereignisse, { zeit: current.ende ?? new Date().toISOString(), art: 'notiz', text }] };
    });
    clearNeuText(neuText);
  };

  return (
    <article className="panel editor-main logbuch" style={{ flex: '1 1 640px' }}>
      <div className="row">
        <span className="label grow">{datum(d.start, locale)} · {fmt(l.dauer, { von: zeit(d.start, locale), bis: d.ende ? zeit(d.ende, locale) : '…' })}</span>
        <span className="muted no-print" style={{ fontSize: 13 }}>{dirty ? l.speichert : l.gespeichert}</span>
      </div>
      {laeuft && <p className="hint-box" style={{ margin: 0 }}>{l.laeuftHinweis}</p>}
      <Field label={l.sitzungTitel} value={d.titel} onChange={(v) => change((x) => ({ ...x, titel: v }))} width="min(100%, 480px)" />

      <details className="table-disclosure session-timeline" open={laeuft}>
        <summary>{l.zeitleiste} ({d.ereignisse.length})</summary>
        {d.ereignisse.length === 0 && <p className="muted" style={{ margin: 0 }}>{l.keineEintraege}</p>}
        <ol className="zeitleiste">
          {d.ereignisse.map((e, i) => (
            <li key={`${e.zeit}-${i}`} className={`ereignis ${e.art}`}>
              <time dateTime={e.zeit}>{zeit(e.zeit, locale)}</time>
              <span className="ereignis-art event-kind">{l[e.art]}</span>
              {gesperrt || laeuft ? (
                <span className="grow">{e.text}</span>
              ) : (
                <input className="grow" value={e.text} aria-label={`${l[e.art]} ${zeit(e.zeit, locale)}`}
                  onChange={(ev) => change((x) => ({ ...x, ereignisse: x.ereignisse.map((y, j) => (j === i ? { ...y, text: ev.target.value } : y)) }))} />
              )}
              {!gesperrt && !laeuft && (
                <button type="button" className="quiet-action no-print" onClick={() => change((x) => ({ ...x, ereignisse: x.ereignisse.filter((_, j) => j !== i) }))}>{l.entfernen}</button>
              )}
            </li>
          ))}
        </ol>
        {!gesperrt && !laeuft && (
          <form className="row no-print" onSubmit={(e) => { e.preventDefault(); void notizSubmit.run(eintragen); }}>
            <input className="grow" value={neuText} onChange={(e) => setNeuText(e.target.value)} placeholder={l.eintragHinzu} aria-label={l.eintragHinzu} />
            <button type="submit" disabled={!neuText.trim() || notizSubmit.busy}>{l.eintragHinzu}</button>
          </form>
        )}
        {notizSubmit.error && <p className="error" role="alert">{notizSubmit.error}</p>}
      </details>

      {!laeuft && (
        <>
          {gesperrt ? (
            <>
              {lb.zusammenfassung && <Section title={l.zusammenfassung}><p className="prose" style={{ margin: 0 }}>{lb.zusammenfassung}</p></Section>}
              {lb.belohnungen && <Section title={l.belohnungen}><p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{lb.belohnungen}</p></Section>}
            </>
          ) : (
            <>
              <TextBlock label={l.zusammenfassung} value={lb.zusammenfassung} onChange={(v) => setLb((x) => ({ ...x, zusammenfassung: v }))} rows={5} />
              <TextBlock label={l.belohnungen} value={lb.belohnungen} onChange={(v) => setLb((x) => ({ ...x, belohnungen: v }))} rows={2} />
            </>
          )}
          <Section title={l.faeden} actions={gesperrt ? undefined : <button type="button" className="no-print" onClick={() => {
            const faden = { id: crypto.randomUUID(), text: '', erledigt: false };
            setLb((x) => ({ ...x, offeneFaeden: [...x.offeneFaeden, faden] }));
          }}>{l.fadenHinzu}</button>}>
            <ul className="check-liste">
              {lb.offeneFaeden.map((f) => (
                <li key={f.id}>
                  <input type="checkbox" checked={f.erledigt} aria-label={f.text} onChange={(e) => setLb((x) => ({ ...x, offeneFaeden: x.offeneFaeden.map((y) => (y.id === f.id ? { ...y, erledigt: e.target.checked } : y)) }))} />
                  {gesperrt ? <span className="grow">{f.text}</span> : (
                    <input className="grow" value={f.text} aria-label={l.faeden} onChange={(e) => setLb((x) => ({ ...x, offeneFaeden: x.offeneFaeden.map((y) => (y.id === f.id ? { ...y, text: e.target.value } : y)) }))} />
                  )}
                  {!gesperrt && <button type="button" className="quiet-action no-print" onClick={() => setLb((x) => ({ ...x, offeneFaeden: x.offeneFaeden.filter((y) => y.id !== f.id) }))}>{l.entfernen}</button>}
                </li>
              ))}
            </ul>
          </Section>
          <details className="table-disclosure">
            <summary>{l.aufnahmen}</summary>
            <Aufnahmen sitzung={sitzung} beforeConvert={flush} onBusyChange={setTranscribing} />
          </details>
          {lb.transkript && (
            <TranskriptEditor transkript={lb.transkript} gesperrt={gesperrt || transcribing} abenteuerId={sitzung.doc.parentId} l={l}
              onChange={(t) => setLb((x) => ({ ...x, transkript: t }))} />
          )}
          {druck && (
            <DruckRahmen titel={d.titel || datum(d.start, locale)} onClose={() => setDruck(false)}>
              <ChronikEintrag s={d} abenteuerName="" l={l} voll />
            </DruckRahmen>
          )}
          <div className="row no-print">
            <button type="button" onClick={() => setDruck(true)}>{l.abendDrucken}</button>
            <button type="button" className={gesperrt ? undefined : 'primary'} onClick={() => setLb((x) => ({ ...x, abgeschlossen: !x.abgeschlossen }))}>
              {gesperrt ? l.wiederOeffnen : l.abschliessen}
            </button>
            <span className="grow" />
            <ConfirmButton label={l.loeschen} confirm={l.wirklich} onConfirm={() => void removeDoc(sitzung.id)} />
          </div>
        </>
      )}
    </article>
  );
}

function Chronik({ abenteuer, l }: { abenteuer: Doc<Abenteuer>; l: Lx }) {
  const { kampagne, name, liste } = useChronik(abenteuer);
  const [filter, setFilter] = useState('');
  const needle = filter.trim().toLowerCase();
  const treffer = (s: Sitzung) =>
    !needle || [s.titel, s.logbuch.zusammenfassung, s.logbuch.belohnungen, ...s.ereignisse.map((e) => e.text), ...s.logbuch.offeneFaeden.map((f) => f.text), ...(s.logbuch.transkript?.segmente.map((x) => x.text) ?? [])]
      .some((t) => t.toLowerCase().includes(needle));
  const sichtbar = liste.filter((s) => treffer(s.data));
  return (
    <section className="panel logbuch" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="row">
        <h2 className="grow" style={{ margin: 0 }}>{kampagne?.data.name ?? ''}</h2>
        <input type="search" className="no-print" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={l.filter} aria-label={l.filter} style={{ width: 320 }} />
      </div>
      {sichtbar.length === 0 && <p className="muted">{liste.length === 0 ? l.leer : l.keineTreffer}</p>}
      {sichtbar.map((s) => <ChronikEintrag key={s.id} s={s.data} abenteuerName={name.get(s.doc.parentId!) ?? ''} l={l} />)}
    </section>
  );
}

function useChronik(abenteuer: Doc<Abenteuer>) {
  const kampagne = useDoc<Kampagne>(abenteuer.doc.parentId);
  const alleAbenteuer = useDocs<Abenteuer>('abenteuer', abenteuer.doc.parentId);
  const alleSitzungen = useDocs<Sitzung>('sitzung');
  const ids = new Set(alleAbenteuer.map((a) => a.id));
  const name = new Map(alleAbenteuer.map((a) => [a.id, a.data.name]));
  const liste = alleSitzungen
    .filter((s) => s.doc.parentId && ids.has(s.doc.parentId) && s.data.ende)
    .map((s) => ({ ...s, data: normalisiere(s.data) }))
    .sort((a, b) => a.data.start.localeCompare(b.data.start));
  return { kampagne, name, liste };
}

/** Ein Spielabend als lesbarer Eintrag; „voll“ zeigt auch Proben, Treffer, Fäden und Transkript (Druck). */
function ChronikEintrag({ s, abenteuerName, l, voll = false }: { s: Sitzung; abenteuerName: string; l: Lx; voll?: boolean }) {
  const { locale } = useApp();
  const lb = s.logbuch ?? LEER;
  return (
    <article className="chronik-eintrag">
      <h3 style={{ margin: 0 }}>{s.titel || datum(s.start, locale)}</h3>
      <p className="label" style={{ margin: '2px 0 8px' }}>{abenteuerName ? `${abenteuerName} · ` : ''}{datum(s.start, locale)}</p>
      {lb.zusammenfassung && <p className="prose" style={{ margin: '0 0 8px' }}>{lb.zusammenfassung}</p>}
      <ul className="chronik-ereignisse">
        {s.ereignisse.filter((e) => voll || (e.art !== 'schaden' && e.art !== 'probe')).map((e, i) => (
          <li key={i}>{voll && <time>{zeit(e.zeit, locale)} </time>}<span className="event-kind">{l[e.art]}</span> {e.text}</li>
        ))}
      </ul>
      {lb.belohnungen && <p style={{ margin: '8px 0 0' }}><strong>{l.belohnungen}:</strong> {lb.belohnungen}</p>}
      {voll && lb.offeneFaeden.length > 0 && (
        <>
          <p style={{ margin: '8px 0 0' }}><strong>{l.faeden}:</strong></p>
          <ul className="druck-check">{lb.offeneFaeden.map((f) => <li key={f.id}><span className="event-kind">{f.erledigt ? l.erledigt : l.fadenOffen}</span> {f.text}</li>)}</ul>
        </>
      )}
      {voll && lb.transkript && (
        <>
          <p style={{ margin: '8px 0 0' }}><strong>{l.transkript}:</strong></p>
          <div style={{ margin: 0 }}>
            {transkriptAbsaetze(lb.transkript, l.sprecherN).map((a, i) => <p key={i} style={{ margin: '2px 0' }}>{a.name ? <strong>{a.name}: </strong> : null}{a.text}</p>)}
          </div>
        </>
      )}
    </article>
  );
}

type Transkript = NonNullable<LogbuchT['transkript']>;
const minSek = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/** Aufeinanderfolgende Segmente desselben Sprechers zu Absätzen zusammenfassen (für Lesen und Druck). */
function transkriptAbsaetze(t: Transkript, vorlage: string): { name: string; text: string }[] {
  const namen = t.sprecher ?? {};
  const out: { kennung: string | null; name: string; text: string }[] = [];
  for (const s of t.segmente) {
    const kennung = s.sprecher ?? null;
    const letzte = out.at(-1);
    if (letzte && letzte.kennung === kennung) letzte.text += ` ${s.text}`;
    else out.push({ kennung, name: sprecherName(kennung, namen, vorlage), text: s.text });
  }
  return out;
}

function TranskriptEditor({ transkript: t, gesperrt, abenteuerId, l, onChange }: { transkript: Transkript; gesperrt: boolean; abenteuerId: string | null; l: Lx; onChange(t: Transkript): void }) {
  const abenteuer = useDoc<Abenteuer>(abenteuerId);
  const heldNamen = useLive(
    async () => (await store.docs.bulkGet(abenteuer?.data.heldIds ?? [])).filter((d) => d && !d.deleted).map((d) => String((d!.data as { held?: { name?: string } }).held?.name ?? '')).filter(Boolean),
    [abenteuer?.data.heldIds.join(',') ?? ''],
    [] as string[],
  );
  const namen = t.sprecher ?? {};
  const kennungen = [...new Set(t.segmente.map((s) => s.sprecher ?? null).filter((x): x is string => !!x))].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  const anzeigen = (k: string | null) => sprecherName(k, namen, l.sprecherN);
  const setSegment = (i: number, aenderung: Partial<Transkript['segmente'][number]>) => onChange({ ...t, segmente: t.segmente.map((s, j) => (j === i ? { ...s, ...aenderung } : s)) });
  return (
    <Section title={`${l.transkript} · ${t.modell}`}>
      {kennungen.length > 0 && !gesperrt && (
        <div className="sprecher-zuordnung no-print">
          <strong>{l.sprecherTitel}</strong>
          <p className="muted" style={{ margin: '2px 0 8px', fontSize: 13 }}>{l.sprecherHinweis}</p>
          <div className="row">
            {kennungen.map((k) => (
              <label key={k} className="field" style={{ width: 200 }}>
                {fmt(l.sprecherN, { n: k.slice(1) })} · {t.segmente.filter((s) => s.sprecher === k).length}×
                <LiveInput list="sprecher-vorschlaege" value={namen[k] ?? ''} aria-label={fmt(l.nameFuer, { kennung: k })}
                  onCommit={(v) => onChange({ ...t, sprecher: { ...namen, [k]: v } })} />
              </label>
            ))}
            <datalist id="sprecher-vorschlaege">
              {['SL', ...heldNamen].map((n) => <option key={n} value={n} />)}
            </datalist>
          </div>
        </div>
      )}
      {gesperrt ? (
        <div className="transkript">
          {transkriptAbsaetze(t, l.sprecherN).map((a, i) => <p key={i} style={{ margin: '2px 0' }}>{a.name ? <strong>{a.name}: </strong> : null}{a.text}</p>)}
        </div>
      ) : (
        <ol className="transkript">
          {t.segmente.map((sg, i) => (
            <li key={i}>
              <time>{minSek(sg.start)}</time>
              {kennungen.length > 0 && (
                <select value={sg.sprecher ?? ''} aria-label={fmt(l.sprecherFuer, { zeit: minSek(sg.start) })} onChange={(e) => setSegment(i, { sprecher: e.target.value || null })}>
                  <option value="">{l.unbekannt}</option>
                  {kennungen.map((k) => <option key={k} value={k}>{anzeigen(k)}</option>)}
                </select>
              )}
              <LiveInput className="grow" value={sg.text} aria-label={fmt(l.textFuer, { zeit: minSek(sg.start) })} onCommit={(v) => setSegment(i, { text: v })} />
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}

function ChronikDruck({ abenteuer, l, onClose }: { abenteuer: Doc<Abenteuer>; l: Lx; onClose(): void }) {
  const { kampagne, name, liste } = useChronik(abenteuer);
  return (
    <DruckRahmen titel={`${kampagne?.data.name ?? abenteuer.data.name} · ${l.chronik}`} onClose={onClose}>
      <h1>{kampagne?.data.name ?? abenteuer.data.name}</h1>
      {liste.length === 0 && <p>{l.leer}</p>}
      {liste.map((s) => <ChronikEintrag key={s.id} s={s.data} abenteuerName={name.get(s.doc.parentId!) ?? ''} l={l} />)}
    </DruckRahmen>
  );
}
