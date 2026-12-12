import { dsa5, type Abenteuer, type Begegnung, type dnd2024, type LibraryEntry, type Nsc, type Quest, type Szene } from '@wuerfelchronist/shared';
import { APP_NAME, ZeichenSiegel } from '../marke';
import { useApp } from '../lib/app-context';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useDocs, useLive, type Doc } from '../lib/docs';
import { store } from '../lib/store';
import { useSzenen } from './Abenteuer';
import { DndMonsterView } from './Library';
import { useT } from './ui';

/**
 * Druckansichten: eine ruhige, schwarz-weiße Seite über der App. „Drucken“ öffnet den
 * Druckdialog des Browsers; dort lässt sich auch „Als PDF speichern“ wählen.
 */

const L = {
  de: {
    drucken: 'Drucken / als PDF', schliessen: 'Schließen', geheimes: 'Geheimes mitdrucken', gegnerkarten: 'Gegnerkarten anhängen',
    vorlesetext: 'Vorlesetext', wasPassiert: 'Was passiert', proben: 'Proben', wennEsHaengt: 'Wenn es hängt', geheim: 'Geheim', beteiligte: 'Beteiligte',
    weiter: 'Mögliche Fortsetzungen', belohnung: 'Belohnung', szenen: 'Szenen', nscs: 'NSCs', quests: 'Quests', ziele: 'Ziele', hinweise: 'Hinweise',
    gegner: 'Gegnerkarten', keineGegner: 'Keine Gegner mit Werten in den Begegnungen.', ort: 'Ort', mod: 'Mod.', sg: 'SG', fehlt: 'fehlt',
    offen: 'offen', aktiv: 'aktiv', erledigt: 'erledigt', gescheitert: 'gescheitert', lep: 'LeP', ini: 'INI', rs: 'RS', be: 'BE', gs: 'GS', sk: 'SK', zk: 'ZK', vw: 'VW',
    sf: 'Sonderfertigkeiten', zauber: 'Zauber', angriffe: 'Angriffe', anzahl: '{n}×',
  },
  en: {
    drucken: 'Print / save as PDF', schliessen: 'Close', geheimes: 'Include secrets', gegnerkarten: 'Append enemy cards',
    vorlesetext: 'Read-aloud text', wasPassiert: 'What happens', proben: 'Checks', wennEsHaengt: 'If the players get stuck', geheim: 'Secret', beteiligte: 'Involved',
    weiter: 'Possible continuations', belohnung: 'Reward', szenen: 'Scenes', nscs: 'NPCs', quests: 'Quests', ziele: 'Objectives', hinweise: 'Clues',
    gegner: 'Enemy cards', keineGegner: 'No enemies with stats in the encounters.', ort: 'Location', mod: 'Mod.', sg: 'DC', fehlt: 'missing',
    offen: 'open', aktiv: 'active', erledigt: 'done', gescheitert: 'failed', lep: 'LP', ini: 'INI', rs: 'PRO', be: 'ENC', gs: 'MOV', sk: 'SPI', zk: 'TOU', vw: 'DO',
    sf: 'Special abilities', zauber: 'Spells', angriffe: 'Attacks', anzahl: '{n}×',
  },
};
type Lx = (typeof L)['de'];

export function DruckRahmen({ titel, onClose, optionen, children }: { titel: string; onClose(): void; optionen?: ReactNode; children: ReactNode }) {
  const l = useT(L);
  const { locale } = useApp();
  const schliessen = useRef(onClose);
  schliessen.current = onClose;
  useEffect(() => {
    document.body.classList.add('druck-offen');
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && schliessen.current();
    window.addEventListener('keydown', esc);
    return () => {
      document.body.classList.remove('druck-offen');
      window.removeEventListener('keydown', esc);
    };
  }, []);
  return createPortal(
    <div className="druck-ansicht" role="dialog" aria-modal="true" aria-label={titel}>
      <div className="druck-leiste no-print">
        <strong className="grow">{titel}</strong>
        {optionen}
        <button type="button" className="primary" onClick={() => window.print()}>{l.drucken}</button>
        <button type="button" onClick={onClose} autoFocus>{l.schliessen}</button>
      </div>
      <div className="druck-seite">
        {children}
        <footer className="druck-fuss">
          <ZeichenSiegel size={36} />
          <span>{APP_NAME[locale]}</span>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

function Option({ label, wert, setze }: { label: string; wert: boolean; setze(v: boolean): void }) {
  return (
    <label className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
      <input type="checkbox" checked={wert} onChange={(e) => setze(e.target.checked)} style={{ minHeight: 0 }} />
      {label}
    </label>
  );
}

// ------------------------------------------------------------------ Abenteuer

export function AbenteuerDruck({ abenteuer, onClose }: { abenteuer: Doc<Abenteuer>; onClose(): void }) {
  const l = useT(L);
  const [geheim, setGeheim] = useState(true);
  const [karten, setKarten] = useState(true);
  const szenen = useSzenen(abenteuer.id);
  const nscs = useDocs<Nsc>('nsc', abenteuer.id);
  const quests = useDocs<Quest>('quest', abenteuer.id);
  const a = abenteuer.data;
  return (
    <DruckRahmen titel={a.name} onClose={onClose} optionen={<>
      <Option label={l.geheimes} wert={geheim} setze={setGeheim} />
      <Option label={l.gegnerkarten} wert={karten} setze={setKarten} />
    </>}>
      <h1>{a.name}</h1>
      {a.beschreibung && <p className="prose">{a.beschreibung}</p>}
      <h2>{l.szenen}</h2>
      {szenen.map((s, i) => <SzeneDruck key={s.id} szene={s.data} nr={i + 1} szenen={szenen} nscs={nscs} geheim={geheim} l={l} />)}
      {nscs.length > 0 && (
        <section className="druck-block">
          <h2>{l.nscs}</h2>
          {[...nscs].sort((x, y) => x.data.name.localeCompare(y.data.name)).map((n) => (
            <div key={n.id} className="druck-eintrag">
              <h3>{n.data.name}{n.data.rolle ? <span className="druck-zusatz"> · {n.data.rolle}</span> : null}</h3>
              {n.data.beschreibung && <p>{n.data.beschreibung}</p>}
              {geheim && n.data.geheim && <p className="druck-geheim"><strong>{l.geheim}:</strong> {n.data.geheim}</p>}
            </div>
          ))}
        </section>
      )}
      {quests.length > 0 && (
        <section className="druck-block">
          <h2>{l.quests}</h2>
          {quests.map((q) => (
            <div key={q.id} className="druck-eintrag">
              <h3>{q.data.titel} <span className="druck-zusatz">· {l[q.data.status]}</span></h3>
              {q.data.ziele.length > 0 && <ul className="druck-check">{q.data.ziele.map((z) => <li key={z.id}>{z.erledigt ? '☑' : '☐'} {z.text}</li>)}</ul>}
              {geheim && q.data.hinweise.length > 0 && <p><strong>{l.hinweise}:</strong> {q.data.hinweise.map((h) => h.text).join(' · ')}</p>}
              {q.data.belohnung && <p><strong>{l.belohnung}:</strong> {q.data.belohnung}</p>}
            </div>
          ))}
        </section>
      )}
      {karten && <GegnerKarten abenteuer={abenteuer} l={l} />}
    </DruckRahmen>
  );
}

function SzeneDruck({ szene: d, nr, szenen, nscs, geheim, l }: { szene: Szene; nr: number; szenen: Doc<Szene>[]; nscs: Doc<Nsc>[]; geheim: boolean; l: Lx }) {
  const ausgaenge = d.ausgaenge.map((id) => szenen.find((s) => s.id === id)).filter(Boolean) as Doc<Szene>[];
  const ohneAt = (t: string) => t.replace(/@([\p{L}\p{M}'-]+)/gu, '$1');
  return (
    <section className="druck-szene">
      <h3>{nr} · {d.titel}{d.ort ? <span className="druck-zusatz"> · {d.ort}</span> : null}</h3>
      {d.vorlesetext && <blockquote className="druck-vorlesen">{d.vorlesetext}</blockquote>}
      {d.wasPassiert && <p><strong>{l.wasPassiert}:</strong> {ohneAt(d.wasPassiert)}</p>}
      {d.proben.length > 0 && (
        <p><strong>{l.proben}:</strong> {d.proben.map((p) => (p.system === 'dsa5'
          ? `${p.name} (${p.probe.join('/')})${p.anwendung ? ` – ${p.anwendung}` : ''} ${l.mod} ${p.mod === null ? l.fehlt : p.mod > 0 ? `+${p.mod}` : p.mod}`
          : `${p.name} ${l.sg} ${p.sg ?? l.fehlt}`)).join(' · ')}</p>
      )}
      {d.wennEsHaengt && <p><strong>{l.wennEsHaengt}:</strong> {ohneAt(d.wennEsHaengt)}</p>}
      {geheim && d.geheim && <p className="druck-geheim"><strong>{l.geheim}:</strong> {d.geheim}</p>}
      {d.beteiligte.length > 0 && (
        <p><strong>{l.beteiligte}:</strong> {d.beteiligte.map((b) => {
          const n = b.art === 'nsc' ? nscs.find((x) => x.id === b.ref) : undefined;
          return `${b.name}${n?.data.rolle ? ` (${n.data.rolle})` : ''}`;
        }).join(' · ')}</p>
      )}
      {ausgaenge.length > 0 && <p><strong>{l.weiter}:</strong> {ausgaenge.map((a) => `${szenen.indexOf(a) + 1} · ${a.data.titel}`).join(' · ')}</p>}
      {d.belohnung && <p><strong>{l.belohnung}:</strong> {d.belohnung}</p>}
    </section>
  );
}

// ------------------------------------------------------------------ Gegnerkarten

function GegnerKarten({ abenteuer, l }: { abenteuer: Doc<Abenteuer>; l: Lx }) {
  const begegnungen = useDocs<Begegnung>('begegnung', abenteuer.id);
  const gegner = begegnungen.flatMap(b => b.data.gegner);
  const ids = [...new Set(gegner.map(g => g.libraryId))];
  const eintraege = useLive(
    async () => new Map((await store.library.bulkGet(ids)).filter(Boolean).map(x => [x!.id, x!.entry])),
    [ids.join(',')],
    new Map<string, LibraryEntry>(),
  );
  // Nur unveränderte Gegner teilen sich eine Karte. Vorlagen können mehrere Körper haben.
  const karten = new Map<string, Begegnung['gegner'][number]>();
  gegner.forEach((g, index) => {
    const key = g.werte ? 'variante:' + index : g.libraryId;
    if ((karten.get(key)?.anzahl ?? 0) < g.anzahl) karten.set(key, g);
  });
  return (
    <section className="druck-block druck-neue-seite">
      <h2>{l.gegner}</h2>
      {karten.size === 0 && <p>{l.keineGegner}</p>}
      <div className="gegner-karten">
        {[...karten].map(([key, g]) => {
          const e = eintraege.get(g.libraryId);
          const { anzahl } = g;
          if (!e && !g.werte) return null;
          return (
            <article key={key} className="gegner-karte">
              <h3>{g.name}{anzahl > 1 ? <span className="druck-zusatz"> · {l.anzahl.replace('{n}', String(anzahl))}</span> : null}</h3>
              {e?.system === 'dnd2024' ? <DndMonsterView m={e.data as unknown as dnd2024.DndMonster} /> :
                <Dsa5Karte k={g.werte ?? e!.data as dsa5.Dsa5Kreatur} l={l} />}
              {anzahl > 0 && (
                <div className="lp-kaestchen" aria-hidden="true">
                  {Array.from({ length: Math.min(anzahl, 8) }, (_, i) => <span key={i}>{i + 1}: ________</span>)}
                </div>
              )}
              {e?.source?.title && <p className="druck-quelle">{e.source.title}{e.source.page ? `, S. ${e.source.page}` : ''}</p>}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function Dsa5Karte({ k, l }: { k: dsa5.Dsa5Kreatur; l: Lx }) {
  const w = (v: number | null | undefined) => (v === null || v === undefined ? '–' : String(v));
  return (
    <>
      <table className="druck-werte">
        <tbody>
          <tr>{dsa5.DSA5_EIGENSCHAFTEN.map((e) => <th key={e}>{e}</th>)}</tr>
          <tr>{dsa5.DSA5_EIGENSCHAFTEN.map((e) => <td key={e}>{w(k.eigenschaften?.[e])}</td>)}</tr>
        </tbody>
      </table>
      <p>
        <strong>{l.lep}</strong> {w(k.lep)}{k.asp != null ? ` · AsP ${k.asp}` : ''}{k.kap != null ? ` · KaP ${k.kap}` : ''} · <strong>{l.ini}</strong> {k.ini ?? '–'} · <strong>{l.rs}/{l.be}</strong> {w(k.rs)}/{w(k.be)} · {l.vw} {w(k.vw)} · {l.sk} {w(k.sk)} · {l.zk} {w(k.zk)} · {l.gs} {w(k.gs)}
      </p>
      {k.angriffe.length > 0 && (
        <p><strong>{l.angriffe}:</strong> {k.angriffe.map((a) => `${a.name}: ${a.fk != null ? `FK ${a.fk}` : `AT ${w(a.at)}${a.pa != null ? ` PA ${a.pa}` : ''}`} TP ${a.tp ?? '–'}${a.rw ? ` RW ${a.rw}` : ''}`).join(' · ')}</p>
      )}
      {k.sonderfertigkeiten.length > 0 && <p><strong>{l.sf}:</strong> {k.sonderfertigkeiten.join(', ')}</p>}
      {k.zauber.length > 0 && <p><strong>{l.zauber}:</strong> {k.zauber.map((z) => `${z.name} ${w(z.fw)}`).join(', ')}</p>}
      {k.notizen && <p>{k.notizen}</p>}
    </>
  );
}

/** Nur die Gegnerkarten (aus dem Bereich Begegnungen). */
export function GegnerKartenDruck({ abenteuer, onClose }: { abenteuer: Doc<Abenteuer>; onClose(): void }) {
  const l = useT(L);
  return (
    <DruckRahmen titel={`${abenteuer.data.name} · ${l.gegner}`} onClose={onClose}>
      <GegnerKarten abenteuer={abenteuer} l={l} />
    </DruckRahmen>
  );
}
