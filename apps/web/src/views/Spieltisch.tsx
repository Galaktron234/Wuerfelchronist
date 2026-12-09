import {
  dnd2024,
  dsa5,
  heilen,
  naechsterZug,
  nachInitiative,
  schadenAnwenden,
  type Abenteuer,
  type Begegnung,
  type Kaempfer,
  type Kampf,
  type Nsc,
  type Probe,
  type Sitzung,
  type SystemId,
  type Szene,
} from '@slz/shared';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useApp } from '../lib/app-context';
import { updateData, useDoc, useDocs, useLive, type Doc } from '../lib/docs';
import { ereignis, gegnerAusBegegnung, heldenKaempfer, kaempferAusEintrag, kampfStarten, sitzungStarten, useAktiveSitzung } from '../lib/kampf';
import { store } from '../lib/store';
import { useSzenen } from './Abenteuer';
import { ConfirmButton, fmt, LibraryPicker, useT } from './ui';

const L = {
  de: {
    titel: 'Spieltisch', keinAbenteuer: 'Wähle zuerst ein Abenteuer (Bereich Abenteuer).', starten: 'Spielabend beginnen',
    bereit: 'Bereit für den nächsten Spielabend. Die App merkt sich still, was passiert; das Logbuch füllst du danach.',
    laeuft: 'Sitzung läuft · {dauer}', beenden: 'Spielabend beenden', wirklich: 'Wirklich beenden?', notiz: 'Schnellnotiz (N)', notieren: 'Notieren',
    szene: 'Szene {nr} von {n}', keineSzene: 'Dieses Abenteuer hat noch keine Szene.', vorlesetext: 'Vorlesetext', lesemodus: 'Lesemodus', schliessen: 'Schließen',
    proben: 'Proben in dieser Szene', wennEsHaengt: 'Wenn es hängt', geheim: 'Geheim · nur SL', weiter: 'Weiter zu', beteiligte: 'Beteiligte', szeneWaehlen: 'Szene wechseln',
    probeFuer: 'Probe auf {name}', held: 'Held', ohneHeld: 'ohne Held (Werte eintragen)', fw: 'FW', mod: 'Modifikator', modFehlt: 'Modifikator fehlt in der Szene, 0 angenommen.',
    wuerfe: 'Würfle 3W20 und trage ein', wurf: 'Wurf', eintragen: 'Ins Protokoll', eingetragen: 'Eingetragen.', bonus: 'Bonus', modus: 'Würfe',
    normal: 'normal', vorteil: 'Vorteil', nachteil: 'Nachteil', sg: 'SG', sgFehlt: 'SG fehlt in der Szene.', gesamt: 'Gesamt', erfolg: 'Erfolg', misserfolg: 'Misserfolg',
    gelungen: 'Gelungen', misslungen: 'Misslungen', 'kritischer-erfolg': 'Kritischer Erfolg', 'spektakulaerer-erfolg': 'Spektakulärer Erfolg', patzer: 'Patzer',
    'spektakulaerer-patzer': 'Spektakulärer Patzer', qs: 'QS {qs}', fpUebrig: '{fp} FP übrig',
    kampf: 'Kampf · Runde {runde}', keinKampf: 'Kein Kampf.', kampfBeginnen: 'Kampf beginnen', begegnung: 'Begegnung', nurHelden: 'nur Helden, Gegner danach hinzufügen',
    naechster: 'Nächster Zug', kampfEnde: 'Kampf beenden', amZug: 'ist dran', iniFehlt: 'INI fehlt: würfeln und eintragen', ini: 'INI',
    lp: 'LeP', ap: 'AsP/KaP', rs: 'RS', schaden: 'TP', treffer: 'Treffer', heilung: 'Heilen', rsIgnorieren: 'RS ignorieren', schmerz: 'Schmerz {n}', besiegt: 'kampfunfähig',
    zustand: 'Zustand', runden: 'KR', hinzu: 'Hinzufügen', kaempferHinzu: 'Gegner hinzufügen', entfernen: 'Entfernen', sp: '{sp} SP',
    'kampf-start': 'Kampf', geheimZeigen: 'Geheimes zeigen', geheimVerbergen: 'Geheimes verbergen',
  },
  en: {
    titel: 'Game table', keinAbenteuer: 'Choose an adventure first (Adventure area).', starten: 'Start game session',
    bereit: 'Ready for the next session. The app quietly records what happens; you fill the logbook afterwards.',
    laeuft: 'Session running · {dauer}', beenden: 'End session', wirklich: 'Really end?', notiz: 'Quick note (N)', notieren: 'Note',
    szene: 'Scene {nr} of {n}', keineSzene: 'This adventure has no scene yet.', vorlesetext: 'Read-aloud text', lesemodus: 'Reading mode', schliessen: 'Close',
    proben: 'Checks in this scene', wennEsHaengt: 'If the players get stuck', geheim: 'Secret · GM only', weiter: 'Leads to', beteiligte: 'Involved', szeneWaehlen: 'Change scene',
    probeFuer: 'Check: {name}', held: 'Hero', ohneHeld: 'no hero (enter values)', fw: 'SR', mod: 'Modifier', modFehlt: 'Modifier missing in the scene, 0 assumed.',
    wuerfe: 'Roll 3d20 and enter', wurf: 'Roll', eintragen: 'Add to record', eingetragen: 'Recorded.', bonus: 'Bonus', modus: 'Rolls',
    normal: 'normal', vorteil: 'advantage', nachteil: 'disadvantage', sg: 'DC', sgFehlt: 'DC missing in the scene.', gesamt: 'Total', erfolg: 'Success', misserfolg: 'Failure',
    gelungen: 'Success', misslungen: 'Failure', 'kritischer-erfolg': 'Critical success', 'spektakulaerer-erfolg': 'Spectacular success', patzer: 'Botch',
    'spektakulaerer-patzer': 'Spectacular botch', qs: 'QL {qs}', fpUebrig: '{fp} SP left',
    kampf: 'Combat · round {runde}', keinKampf: 'No combat.', kampfBeginnen: 'Start combat', begegnung: 'Encounter', nurHelden: 'heroes only, add enemies afterwards',
    naechster: 'Next turn', kampfEnde: 'End combat', amZug: 'acts now', iniFehlt: 'INI missing: roll and enter', ini: 'INI',
    lp: 'HP', ap: 'AE/KP', rs: 'AC', schaden: 'DMG', treffer: 'Hit', heilung: 'Heal', rsIgnorieren: 'ignore PRO', schmerz: 'Pain {n}', besiegt: 'down',
    zustand: 'Condition', runden: 'rds', hinzu: 'Add', kaempferHinzu: 'Add enemy', entfernen: 'Remove', sp: '{sp} DP',
    'kampf-start': 'Combat', geheimZeigen: 'Show secrets', geheimVerbergen: 'Hide secrets',
  },
};
type Lx = (typeof L)['de'];

export function SpieltischView() {
  const l = useT(L);
  const { abenteuerId } = useApp();
  const abenteuer = useDoc<Abenteuer>(abenteuerId);
  const sitzung = useAktiveSitzung(abenteuerId);
  const szenen = useSzenen(abenteuerId);
  if (!abenteuer) return <><h1>{l.titel}</h1><p className="panel muted">{l.keinAbenteuer}</p></>;
  if (!sitzung) {
    return (
      <>
        <h1>{l.titel}</h1>
        <section className="panel row">
          <p className="grow" style={{ margin: 0 }}>{l.bereit}</p>
          <button type="button" className="primary" onClick={() => void sitzungStarten(abenteuer, szenen[0]?.id ?? null)}>{l.starten}</button>
        </section>
      </>
    );
  }
  return <Cockpit abenteuer={abenteuer} sitzung={sitzung} l={l} />;
}

function dauer(start: string, jetzt: number): string {
  const min = Math.max(0, Math.floor((jetzt - Date.parse(start)) / 60000));
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} h`;
}

function Cockpit({ abenteuer, sitzung, l }: { abenteuer: Doc<Abenteuer>; sitzung: Doc<Sitzung>; l: Lx }) {
  const szenen = useSzenen(abenteuer.id);
  const [jetzt, setJetzt] = useState(Date.now());
  const [notiz, setNotiz] = useState('');
  const notizRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setInterval(() => setJetzt(Date.now()), 30_000);
    const key = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        e.preventDefault();
        notizRef.current?.focus();
      }
    };
    window.addEventListener('keydown', key);
    return () => {
      clearInterval(t);
      window.removeEventListener('keydown', key);
    };
  }, []);
  const s = sitzung.data;
  const aktuell = szenen.find((x) => x.id === s.aktuelleSzeneId) ?? szenen[0] ?? null;

  const notieren = () => {
    const text = notiz.trim();
    if (!text) return;
    void updateData<Sitzung>(sitzung.id, (x) => ({ ...x, ereignisse: [...x.ereignisse, ereignis('notiz', text, aktuell?.id)] }));
    setNotiz('');
  };
  const szeneWechseln = (id: string) => {
    const z = szenen.find((x) => x.id === id);
    if (!z) return;
    void updateData<Sitzung>(sitzung.id, (x) => ({
      ...x,
      aktuelleSzeneId: id,
      besuchteSzenen: x.besuchteSzenen.includes(id) ? x.besuchteSzenen : [...x.besuchteSzenen, id],
      ereignisse: [...x.ereignisse, ereignis('szene', z.data.titel, id)],
    }));
  };
  const beenden = () =>
    void updateData<Sitzung>(sitzung.id, (x) => ({ ...x, ende: new Date().toISOString(), kampf: null, ereignisse: [...x.ereignisse, ereignis('notiz', 'Spielabend beendet')] }));

  return (
    <>
      <div className="row cockpit-leiste">
        <strong className="grow">{fmt(l.laeuft, { dauer: dauer(s.start, jetzt) })}</strong>
        <form className="row" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); notieren(); }}>
          <input ref={notizRef} aria-label={l.notiz} placeholder={l.notiz} value={notiz} onChange={(e) => setNotiz(e.target.value)} style={{ width: 320 }} />
          <button type="submit" disabled={!notiz.trim()}>{l.notieren}</button>
        </form>
        <ConfirmButton label={l.beenden} confirm={l.wirklich} onConfirm={beenden} />
      </div>
      <div className="cockpit">
        <div className="cockpit-main">
          {aktuell ? (
            <SzeneAmTisch szene={aktuell} nr={szenen.indexOf(aktuell) + 1} szenen={szenen} abenteuer={abenteuer} sitzung={sitzung} onWechsel={szeneWechseln} l={l} />
          ) : (
            <p className="panel muted">{l.keineSzene}</p>
          )}
        </div>
        <KampfTracker abenteuer={abenteuer} sitzung={sitzung} szeneId={aktuell?.id ?? null} l={l} />
      </div>
    </>
  );
}

// ------------------------------------------------------------------ Szene

function mitVerweisen(text: string, nscs: Doc<Nsc>[]): ReactNode[] {
  // @Name markiert NSCs; bekannte Namen werden hervorgehoben und zeigen die Rolle.
  const parts = text.split(/(@[\p{L}\p{M}'-]+)/u);
  return parts.map((p, i) => {
    if (!p.startsWith('@')) return p;
    const name = p.slice(1);
    const n = nscs.find((x) => x.data.name.toLowerCase() === name.toLowerCase() || x.data.name.toLowerCase().startsWith(`${name.toLowerCase()} `));
    return n ? <span key={i} className="nsc-ref" title={n.data.rolle || undefined}>{name}</span> : <span key={i}>{name}</span>;
  });
}

function SzeneAmTisch({ szene, nr, szenen, abenteuer, sitzung, onWechsel, l }: {
  szene: Doc<Szene>;
  nr: number;
  szenen: Doc<Szene>[];
  abenteuer: Doc<Abenteuer>;
  sitzung: Doc<Sitzung>;
  onWechsel(id: string): void;
  l: Lx;
}) {
  const d = szene.data;
  const nscs = useDocs<Nsc>('nsc', abenteuer.id);
  const [probe, setProbe] = useState<Probe | null>(null);
  const [lesen, setLesen] = useState(false);
  const [geheim, setGeheim] = useState(true);
  useEffect(() => setProbe(null), [szene.id]);
  const ausgaenge = d.ausgaenge.map((id) => szenen.find((s) => s.id === id)).filter(Boolean) as typeof szenen;

  return (
    <article className="panel szene-tisch">
      <div className="row">
        <span className="label grow">{fmt(l.szene, { nr, n: szenen.length })}{d.ort ? ` · ${d.ort}` : ''}</span>
        <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {l.szeneWaehlen}
          <select value={szene.id} onChange={(e) => onWechsel(e.target.value)}>
            {szenen.map((s, i) => <option key={s.id} value={s.id}>{i + 1} · {s.data.titel}</option>)}
          </select>
        </label>
      </div>
      <h2 className="szene-titel">{d.titel}</h2>
      {d.vorlesetext && (
        <section className="vorlesen">
          <div className="row"><span className="label grow">{l.vorlesetext}</span><button type="button" onClick={() => setLesen(true)}>{l.lesemodus}</button></div>
          <p className="prose">{d.vorlesetext}</p>
        </section>
      )}
      {lesen && (
        <div className="lesemodus" role="dialog" aria-modal="true" aria-label={l.lesemodus}>
          <p className="prose">{d.vorlesetext}</p>
          <button type="button" className="primary" autoFocus onClick={() => setLesen(false)}>{l.schliessen}</button>
        </div>
      )}
      {d.wasPassiert && <p style={{ margin: 0 }}>{mitVerweisen(d.wasPassiert, nscs)}</p>}

      {d.proben.length > 0 && (
        <section>
          <span className="label">{l.proben}</span>
          <div className="row" style={{ gap: 8, marginTop: 6 }}>
            {d.proben.map((p) => {
              const wert = p.system === 'dsa5' ? (p.mod === null ? null : p.mod === 0 ? '±0' : p.mod > 0 ? `+${p.mod}` : `−${-p.mod}`) : p.sg === null ? null : `${l.sg} ${p.sg}`;
              return (
                <button key={p.id} type="button" className={`probe-chip${wert === null ? ' fehlt' : ''}`} aria-pressed={probe?.id === p.id} onClick={() => setProbe(probe?.id === p.id ? null : p)}>
                  {p.name} · {p.system === 'dsa5' ? p.probe.join('/') : p.attribut.toUpperCase()} · {wert ?? (p.system === 'dsa5' ? l.modFehlt.split(',')[0] : l.sgFehlt)}
                </button>
              );
            })}
          </div>
          {probe && <ProbeAuswerten key={probe.id} probe={probe} abenteuer={abenteuer} sitzung={sitzung} szeneId={szene.id} l={l} />}
        </section>
      )}

      {d.wennEsHaengt && <section className="hint-box"><span className="label">{l.wennEsHaengt}</span><p style={{ margin: '4px 0 0' }}>{mitVerweisen(d.wennEsHaengt, nscs)}</p></section>}
      {d.geheim && (
        <section className="geheim-box">
          <div className="row"><span className="label grow">{l.geheim}</span><button type="button" onClick={() => setGeheim(!geheim)}>{geheim ? l.geheimVerbergen : l.geheimZeigen}</button></div>
          {geheim && <p style={{ margin: '4px 0 0' }}>{d.geheim}</p>}
        </section>
      )}
      {d.beteiligte.length > 0 && (
        <p style={{ margin: 0 }}>
          <span className="label">{l.beteiligte}: </span>
          {d.beteiligte.map((b) => {
            const n = b.art === 'nsc' ? nscs.find((x) => x.id === b.ref) : undefined;
            return `${b.name}${n?.data.rolle ? ` (${n.data.rolle})` : ''}`;
          }).join(' · ')}
        </p>
      )}
      {ausgaenge.length > 0 && (
        <section>
          <span className="label">{l.weiter}</span>
          <div className="row" style={{ marginTop: 6 }}>
            {ausgaenge.map((a) => <button key={a.id} type="button" className="primary" onClick={() => onWechsel(a.id)}>{szenen.indexOf(a) + 1} · {a.data.titel}</button>)}
          </div>
        </section>
      )}
    </article>
  );
}

// ------------------------------------------------------------------ Proben-Spickzettel

function ProbeAuswerten({ probe, abenteuer, sitzung, szeneId, l }: { probe: Probe; abenteuer: Doc<Abenteuer>; sitzung: Doc<Sitzung>; szeneId: string; l: Lx }) {
  const [eingetragen, setEingetragen] = useState(false);
  const log = (text: string) => {
    void updateData<Sitzung>(sitzung.id, (x) => ({ ...x, ereignisse: [...x.ereignisse, ereignis('probe', text, szeneId)] }));
    setEingetragen(true);
  };
  return (
    <div className="probe-panel" aria-label={fmt(l.probeFuer, { name: probe.name })}>
      <strong>{fmt(l.probeFuer, { name: probe.name })}{probe.system === 'dsa5' && probe.anwendung ? ` (${probe.anwendung})` : ''}</strong>
      {probe.url && <a href={probe.url} target="_blank" rel="noreferrer" style={{ marginLeft: 8 }}>Regel</a>}
      {probe.system === 'dsa5' ? <Dsa5Probe probe={probe} abenteuer={abenteuer} l={l} onLog={log} /> : <DndProbe probe={probe} l={l} onLog={log} />}
      {eingetragen && <span className="ok" role="status">{l.eingetragen}</span>}
    </div>
  );
}

const zahl = (s: string): number | null => (s.trim() === '' || Number.isNaN(Number(s)) ? null : Math.trunc(Number(s)));

function Dsa5Probe({ probe, abenteuer, l, onLog }: { probe: Extract<Probe, { system: 'dsa5' }>; abenteuer: Doc<Abenteuer>; l: Lx; onLog(text: string): void }) {
  const helden = useLive(
    async () => (await store.docs.bulkGet(abenteuer.data.heldIds)).filter((d) => d && !d.deleted).map((d) => ({ id: d!.id, held: (d!.data as unknown as { held: dsa5.Dsa5Held }).held })),
    [abenteuer.data.heldIds.join(',')],
    [] as { id: string; held: dsa5.Dsa5Held }[],
  );
  const [heldId, setHeldId] = useState<string>('');
  const held = helden.find((h) => h.id === heldId)?.held;
  const eig = probe.probe as dsa5.Eigenschaft[];
  const [manuell, setManuell] = useState<Record<string, string>>({});
  const [fwManuell, setFwManuell] = useState('');
  const [mod, setMod] = useState(String(probe.mod ?? 0));
  const [w, setW] = useState(['', '', '']);
  useEffect(() => {
    if (!heldId && helden[0]) setHeldId(helden[0].id);
  }, [helden, heldId]);

  const talentKey = probe.talentId.split(':').pop();
  const werte = Object.fromEntries(dsa5.DSA5_EIGENSCHAFTEN.map((e) => [e, held ? held.eigenschaften[e] : (zahl(manuell[e] ?? '') ?? 0)])) as dsa5.Eigenschaftswerte;
  const fw = held ? (held.talente.find((t) => t.id === talentKey)?.fw ?? 0) : (zahl(fwManuell) ?? 0);
  const wuerfe = w.map((x) => zahl(x));
  let ergebnis: dsa5.FertigkeitsprobeErgebnis | null = null;
  if (wuerfe.every((x) => x !== null && x >= 1 && x <= 20) && eig.length === 3) {
    try {
      ergebnis = dsa5.fertigkeitsprobe({ eigenschaften: eig as [dsa5.Eigenschaft, dsa5.Eigenschaft, dsa5.Eigenschaft], werte, fw, modifikator: zahl(mod) ?? 0, wuerfe: wuerfe as [number, number, number] });
    } catch {
      ergebnis = null;
    }
  }
  const text = ergebnis ? `${l[ergebnis.art]}${ergebnis.gelungen ? ` · ${fmt(l.qs, { qs: ergebnis.qs })}` : ''}` : '';

  return (
    <div className="probe-form">
      {probe.mod === null && <p className="warn-text" style={{ margin: 0 }}>{l.modFehlt}</p>}
      <div className="row">
        <label className="field">
          {l.held}
          <select value={heldId} onChange={(e) => setHeldId(e.target.value)}>
            {helden.map((h) => <option key={h.id} value={h.id}>{h.held.name}</option>)}
            <option value="">{l.ohneHeld}</option>
          </select>
        </label>
        {eig.map((e, i) => (
          <label key={i} className="field" style={{ width: 70 }}>
            {e}
            {held ? <output className="wert">{held.eigenschaften[e]}</output> : (
              <input type="number" value={manuell[e] ?? ''} onChange={(ev) => setManuell({ ...manuell, [e]: ev.target.value })} aria-label={e} />
            )}
          </label>
        ))}
        <label className="field" style={{ width: 70 }}>
          {l.fw}
          {held ? <output className="wert">{fw}</output> : <input type="number" value={fwManuell} onChange={(e) => setFwManuell(e.target.value)} aria-label={l.fw} />}
        </label>
        <label className="field" style={{ width: 90 }}>
          {l.mod}
          <input type="number" value={mod} onChange={(e) => setMod(e.target.value)} aria-label={l.mod} />
        </label>
      </div>
      <div className="row">
        <span>{l.wuerfe}:</span>
        {w.map((x, i) => (
          <input key={i} className="wuerfel" type="number" min={1} max={20} value={x} aria-label={`${l.wurf} ${i + 1} (${eig[i]})`}
            onChange={(e) => setW(w.map((y, j) => (j === i ? e.target.value : y)))} />
        ))}
        {ergebnis && (
          <span className={`probe-ergebnis ${ergebnis.gelungen ? 'gut' : 'schlecht'}`} role="status">
            {text}{ergebnis.gelungen ? ` · ${fmt(l.fpUebrig, { fp: ergebnis.fpUebrig })}` : ''}
          </span>
        )}
        {ergebnis && <button type="button" onClick={() => onLog(`${probe.name} (${held?.name ?? '–'}): ${text}`)}>{l.eintragen}</button>}
      </div>
    </div>
  );
}

function DndProbe({ probe, l, onLog }: { probe: Extract<Probe, { system: 'dnd2024' }>; l: Lx; onLog(text: string): void }) {
  const [bonus, setBonus] = useState('0');
  const [modus, setModus] = useState<dnd2024.RollMode>('normal');
  const [sg, setSg] = useState(String(probe.sg ?? ''));
  const [w, setW] = useState(['', '']);
  const anzahl = modus === 'normal' ? 1 : 2;
  const wuerfe = w.slice(0, anzahl).map((x) => zahl(x));
  let ergebnis: dnd2024.D20TestErgebnis | null = null;
  const ziel = zahl(sg);
  if (ziel !== null && wuerfe.every((x) => x !== null && x >= 1 && x <= 20)) {
    try {
      ergebnis = dnd2024.d20Test({ kind: probe.art === 'rettungswurf' ? 'rettungswurf' : 'attribut', wuerfe: wuerfe as number[], modus, bonus: zahl(bonus) ?? 0, ziel });
    } catch {
      ergebnis = null;
    }
  }
  return (
    <div className="probe-form">
      {probe.sg === null && <p className="warn-text" style={{ margin: 0 }}>{l.sgFehlt}</p>}
      <div className="row">
        <label className="field" style={{ width: 90 }}>{l.bonus}<input type="number" value={bonus} onChange={(e) => setBonus(e.target.value)} /></label>
        <label className="field" style={{ width: 90 }}>{l.sg}<input type="number" value={sg} onChange={(e) => setSg(e.target.value)} /></label>
        <label className="field">
          {l.modus}
          <select value={modus} onChange={(e) => setModus(e.target.value as dnd2024.RollMode)}>
            <option value="normal">{l.normal}</option>
            <option value="vorteil">{l.vorteil}</option>
            <option value="nachteil">{l.nachteil}</option>
          </select>
        </label>
      </div>
      <div className="row">
        <span>d20:</span>
        {Array.from({ length: anzahl }, (_, i) => (
          <input key={i} className="wuerfel" type="number" min={1} max={20} value={w[i]} aria-label={`${l.wurf} ${i + 1}`} onChange={(e) => setW(w.map((y, j) => (j === i ? e.target.value : y)))} />
        ))}
        {ergebnis && (
          <span className={`probe-ergebnis ${ergebnis.erfolg ? 'gut' : 'schlecht'}`} role="status">
            {l.gesamt} {ergebnis.gesamt} · {ergebnis.erfolg ? l.erfolg : l.misserfolg}
          </span>
        )}
        {ergebnis && <button type="button" onClick={() => onLog(`${probe.name}: ${ergebnis!.gesamt} vs. ${l.sg} ${ziel} · ${ergebnis!.erfolg ? l.erfolg : l.misserfolg}`)}>{l.eintragen}</button>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Kampf-Tracker

function KampfTracker({ abenteuer, sitzung, szeneId, l }: { abenteuer: Doc<Abenteuer>; sitzung: Doc<Sitzung>; szeneId: string | null; l: Lx }) {
  const kampf = sitzung.data.kampf;
  const system = abenteuer.data.system;
  const begegnungen = useDocs<Begegnung>('begegnung', abenteuer.id);
  const passend = useMemo(() => [...begegnungen].sort((a, b) => Number(b.data.szeneId === szeneId) - Number(a.data.szeneId === szeneId)), [begegnungen, szeneId]);
  const [wahl, setWahl] = useState('');

  const setKampf = (fn: (k: Kampf) => Kampf | null, log?: ReturnType<typeof ereignis>) =>
    void updateData<Sitzung>(sitzung.id, (x) => ({ ...x, kampf: x.kampf ? fn(x.kampf) : null, ereignisse: log ? [...x.ereignisse, log] : x.ereignisse }));

  if (!kampf) {
    const beginnen = async () => {
      const b = begegnungen.find((x) => x.id === wahl);
      const kaempfer = [...(await heldenKaempfer(abenteuer.data)), ...(b ? await gegnerAusBegegnung(b.data) : [])];
      await kampfStarten(sitzung.id, kaempfer, b?.id ?? null, b?.data.name ?? l['kampf-start']);
    };
    return (
      <aside className="panel kampf">
        <h3 style={{ margin: 0 }}>{l.keinKampf}</h3>
        <label className="field">
          {l.begegnung}
          <select value={wahl} onChange={(e) => setWahl(e.target.value)}>
            <option value="">{l.nurHelden}</option>
            {passend.map((b) => <option key={b.id} value={b.id}>{b.data.name}</option>)}
          </select>
        </label>
        <button type="button" className="primary" onClick={() => void beginnen()}>{l.kampfBeginnen}</button>
      </aside>
    );
  }

  const order = nachInitiative(kampf.kaempfer);
  const amZug = order[kampf.amZug];
  const aendern = (id: string, fn: (k: Kaempfer) => Kaempfer) => setKampf((k) => ({ ...k, kaempfer: k.kaempfer.map((x) => (x.id === id ? fn(x) : x)) }));
  // Wer gerade dran ist, bleibt dran, auch wenn sich durch eine INI-Eingabe die Reihenfolge ändert.
  const iniSetzen = (id: string, ini: number | null) =>
    setKampf((k) => {
      const vorher = nachInitiative(k.kaempfer)[k.amZug]?.id;
      const kaempfer = k.kaempfer.map((x) => (x.id === id ? { ...x, ini } : x));
      const idx = nachInitiative(kaempfer).findIndex((x) => x.id === vorher);
      return { ...k, kaempfer, amZug: Math.max(0, idx) };
    });

  return (
    <aside className="panel kampf" aria-label={fmt(l.kampf, { runde: kampf.runde })}>
      <div className="row">
        <h3 className="grow" style={{ margin: 0 }}>{fmt(l.kampf, { runde: kampf.runde })}</h3>
        <button type="button" className="primary" onClick={() => setKampf((k) => naechsterZug(k))}>{l.naechster}</button>
      </div>
      <ol className="kaempfer-liste">
        {order.map((k) => (
          <KaempferZeile key={k.id} k={k} system={system} dran={amZug?.id === k.id} l={l}
            onIni={(v) => iniSetzen(k.id, v)}
            onChange={(fn) => aendern(k.id, fn)}
            onLog={(text) => setKampf((x) => x, ereignis('schaden', text))}
            onRemove={() => setKampf((x) => {
              const vorher = nachInitiative(x.kaempfer)[x.amZug]?.id;
              const kaempfer = x.kaempfer.filter((y) => y.id !== k.id);
              const idx = nachInitiative(kaempfer).findIndex((y) => y.id === vorher);
              return { ...x, kaempfer, amZug: Math.max(0, idx) };
            })} />
        ))}
      </ol>
      <LibraryPicker system={system} kinds={['kreatur', 'nsc']} label={l.kaempferHinzu} onPick={(e) => setKampf((x) => ({ ...x, kaempfer: [...x.kaempfer, kaempferAusEintrag(e, e.name)] }))} />
      <ConfirmButton label={l.kampfEnde} confirm={l.wirklich} onConfirm={() => void updateData<Sitzung>(sitzung.id, (x) => ({
        ...x,
        kampf: null,
        ereignisse: [...x.ereignisse, ereignis('kampf-ende', `${l['kampf-start']}: ${x.kampf?.runde ?? 0} KR; ${(x.kampf?.kaempfer ?? []).filter((y) => y.besiegt).map((y) => y.name).join(', ')}`)],
      }))} />
    </aside>
  );
}

function KaempferZeile({ k, system, dran, l, onIni, onChange, onLog, onRemove }: {
  k: Kaempfer;
  system: SystemId;
  dran: boolean;
  l: Lx;
  onIni(v: number | null): void;
  onChange(fn: (k: Kaempfer) => Kaempfer): void;
  onLog(text: string): void;
  onRemove(): void;
}) {
  const [wert, setWert] = useState('');
  const [ohneRs, setOhneRs] = useState(false);
  const [zustand, setZustand] = useState('');
  const [runden, setRunden] = useState('');
  const [letzter, setLetzter] = useState<string | null>(null);
  const [offen, setOffen] = useState(false);
  const schmerz = system === 'dsa5' ? dsa5.schmerzstufe(Math.max(0, k.lp), k.lpMax) : 0;
  const prozent = Math.max(0, Math.min(100, (k.lp / Math.max(1, k.lpMax)) * 100));

  const treffer = () => {
    const v = zahl(wert);
    if (v === null) return;
    const r = schadenAnwenden(k, system, v, ohneRs);
    onChange(() => r.kaempfer);
    const text = system === 'dsa5' ? `${k.name}: ${v} TP → ${r.abzug} SP` : `${k.name}: ${r.abzug}`;
    setLetzter(system === 'dsa5' ? `${v} TP − RS ${ohneRs ? 0 : k.rs} → ${fmt(l.sp, { sp: r.abzug })}` : `−${r.abzug}`);
    onLog(text);
    setWert('');
  };
  const heilenKlick = () => {
    const v = zahl(wert);
    if (v === null) return;
    onChange((x) => heilen(x, v));
    setLetzter(`+${v}`);
    setWert('');
  };

  return (
    <li className={`kaempfer ${k.seite}${dran ? ' dran' : ''}${k.besiegt ? ' besiegt' : ''}`} aria-current={dran ? 'true' : undefined}>
      <div className="row" style={{ gap: 8 }}>
        <label className="ini-feld">
          <span className="sr-only">{l.ini} {k.name}</span>
          <input type="number" value={k.ini ?? ''} placeholder="?" onChange={(e) => onIni(zahl(e.target.value))} />
        </label>
        <div className="grow">
          <button type="button" className="kaempfer-name" aria-expanded={offen} onClick={() => setOffen(!offen)}>{k.name}</button>
          {dran && <span className="dran-hinweis"> · {l.amZug}</span>}
          <div className="lp-balken" aria-hidden="true"><span style={{ width: `${prozent}%` }} /></div>
          <div className="muted" style={{ fontSize: 13 }}>
            {l.lp} {k.lp}/{k.lpMax}
            {k.ap !== null && ` · ${l.ap} ${k.ap}/${k.apMax}`}
            {` · ${l.rs} ${k.rs}`}
            {schmerz > 0 && <span className="warn-text"> · {fmt(l.schmerz, { n: dsa5Roman(schmerz) })}</span>}
            {k.besiegt && <span className="warn-text"> · {l.besiegt}</span>}
            {k.ini === null && <span className="warn-text"> · {l.iniFehlt}</span>}
          </div>
        </div>
        <button type="button" className="mini" aria-label={`${k.name} ${l.entfernen}`} onClick={onRemove}>✕</button>
      </div>
      {k.zustaende.length > 0 && (
        <ul className="tag-liste">
          {k.zustaende.map((z, i) => (
            <li key={i}>
              <span>{z.name}{z.runden !== undefined ? ` · ${z.runden} ${l.runden}` : ''}</span>
              <button type="button" aria-label={`${z.name} ${l.entfernen}`} onClick={() => onChange((x) => ({ ...x, zustaende: x.zustaende.filter((_, j) => j !== i) }))}>✕</button>
            </li>
          ))}
        </ul>
      )}
      {offen && (
        <div className="kaempfer-aktionen">
          <div className="row" style={{ gap: 6 }}>
            <input type="number" className="wuerfel" value={wert} onChange={(e) => setWert(e.target.value)} aria-label={`${l.schaden} ${k.name}`} placeholder={l.schaden} />
            <button type="button" onClick={treffer}>{l.treffer}</button>
            <button type="button" onClick={heilenKlick}>{l.heilung}</button>
            {system === 'dsa5' && (
              <label className="row" style={{ gap: 4, fontSize: 13 }}>
                <input type="checkbox" checked={ohneRs} onChange={(e) => setOhneRs(e.target.checked)} />{l.rsIgnorieren}
              </label>
            )}
            {letzter && <span className="muted" role="status">{letzter}</span>}
          </div>
          <form className="row" style={{ gap: 6 }} onSubmit={(e) => {
            e.preventDefault();
            if (!zustand.trim()) return;
            const r = zahl(runden);
            onChange((x) => ({ ...x, zustaende: [...x.zustaende, r === null ? { name: zustand.trim() } : { name: zustand.trim(), runden: r }] }));
            setZustand('');
            setRunden('');
          }}>
            <input value={zustand} onChange={(e) => setZustand(e.target.value)} placeholder={l.zustand} aria-label={`${l.zustand} ${k.name}`} style={{ width: 160 }} />
            <input type="number" value={runden} onChange={(e) => setRunden(e.target.value)} placeholder={l.runden} aria-label={l.runden} style={{ width: 70 }} />
            <button type="submit" disabled={!zustand.trim()}>{l.hinzu}</button>
          </form>
        </div>
      )}
    </li>
  );
}

const dsa5Roman = (n: number) => ['', 'I', 'II', 'III', 'IV'][n] ?? String(n);
