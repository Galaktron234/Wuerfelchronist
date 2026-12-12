import {
  dnd2024,
  dsa5,
  heilen,
  initiativeSetzen,
  kaempferEntfernen,
  kaempferKopieren,
  kampfAbschliessen,
  kampfAendern,
  naechsterZug,
  nachInitiative,
  type Abenteuer,
  type Begegnung,
  type Kaempfer,
  type Kampf,
  type Nsc,
  Nsc as NscSchema,
  Quest as QuestSchema,
  Szene as SzeneSchema,
  type Probe,
  type Quest,
  type Sitzung,
  type SystemId,
  type Szene,
} from '@wuerfelchronist/shared';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useApp } from '../lib/app-context';
import { useDraft, useDraftFields, useDraftSubmit } from '../lib/drafts';
import { ViewLoading } from '../lib/view-state';
import { newId, updateData, useAutosave, useDoc, useDocs, useLive, type Doc } from '../lib/docs';
import { ereignis, gegnerAusBegegnung, heldenKaempfer, kaempferAusEintrag, kampfStarten, sitzungBeenden, sitzungStarten, trefferAnwenden, useAktiveSitzung, type TrefferErgebnis } from '../lib/kampf';
import { stopRecording } from '../lib/aufnahme';
import { store } from '../lib/store';
import { ProbeWaehlen, SzeneBearbeiten, useSzenen } from './Abenteuer';
import { GegnerAuswahl } from './GegnerAuswahl';
import { ConfirmButton, fmt, LiveInput, Section, useT } from './ui';
import { AufnahmeKnopf } from './Aufnahme';
import { dsaWerteEinsetzen, KameraWurfAuswahl, passendeWuerfel } from './KameraWurfAuswahl';
import { d20Wert, gueltigerWert, type WurfWert } from '../lib/wuerfel/werte';
import { useKamera } from '../lib/wuerfel/laufzeit';
import { KameraWurfProtokoll } from './WuerfelKamera';

const L = {
  de: {
    titel: 'Spieltisch', keinAbenteuer: 'Wähle zuerst ein Abenteuer (Bereich Abenteuer).', starten: 'Spielabend beginnen',
    bereit: 'Bereit für den nächsten Spielabend. Die App merkt sich still, was passiert; das Logbuch füllst du danach.',
    laeuft: 'Sitzung läuft · {dauer}', beenden: 'Spielabend beenden', wirklich: 'Wirklich beenden?', notiz: 'Schnellnotiz (N)', notieren: 'Notieren',
    szene: 'Szene {nr} von {n}', keineSzene: 'Dieses Abenteuer hat noch keine Szene.', vorlesetext: 'Vorlesetext', lesemodus: 'Lesemodus', schliessen: 'Schließen',
    proben: 'Proben in dieser Szene', wennEsHaengt: 'Wenn es hängt', geheim: 'Geheim · nur SL', beteiligte: 'Beteiligte', szeneWaehlen: 'Szene wechseln',
    probeFuer: 'Probe auf {name}', held: 'Held', ohneHeld: 'ohne Held (Werte eintragen)', fw: 'FW', mod: 'Modifikator', modFehlt: 'Modifikator fehlt in der Szene, 0 angenommen.',
    wuerfe: 'Würfle 3W20 und trage ein', wurf: 'Wurf', eintragen: 'Ins Protokoll', eingetragen: 'Eingetragen.', bonus: 'Bonus', modus: 'Würfe',
    normal: 'normal', vorteil: 'Vorteil', nachteil: 'Nachteil', sg: 'SG', sgFehlt: 'SG fehlt in der Szene.', gesamt: 'Gesamt', erfolg: 'Erfolg', misserfolg: 'Misserfolg',
    gelungen: 'Gelungen', misslungen: 'Misslungen', 'kritischer-erfolg': 'Kritischer Erfolg', 'spektakulaerer-erfolg': 'Spektakulärer Erfolg', patzer: 'Patzer',
    'spektakulaerer-patzer': 'Spektakulärer Patzer', qs: 'QS {qs}', fpUebrig: '{fp} FP übrig',
    kampf: 'Kampf · Runde {runde}', keinKampf: 'Kein Kampf.', kampfBeginnen: 'Kampf beginnen', begegnung: 'Begegnung', nurHelden: 'nur Helden, Gegner danach hinzufügen',
    naechster: 'Nächster Zug', ersteRunde: 'Erste Runde beginnen', initiativeVorbereiten: 'Initiative eintragen; danach die erste Runde beginnen.', kampfEnde: 'Kampf beenden', amZug: 'ist dran', iniFehlt: 'INI fehlt: würfeln und eintragen', ini: 'INI',
    lp: 'LeP', ap: 'AsP/KaP', rs: 'RS', schaden: 'TP', lpDnd: 'TP', rsDnd: 'RK', schadenDnd: 'Schaden', lpMaxDnd: 'TP max', treffer: 'Treffer', heilung: 'Heilen', rsIgnorieren: 'RS ignorieren', schmerz: 'Schmerz {n}', besiegt: 'kampfunfähig',
    zustand: 'Zustand', runden: 'KR', hinzu: 'Hinzufügen', kaempferHinzu: 'Gegner hinzufügen', entfernen: 'Entfernen', sp: '{sp} SP',
    'kampf-start': 'Kampf', geheimZeigen: 'Geheimes zeigen', geheimVerbergen: 'Geheimes verbergen',
    bearbeiten: 'Szene bearbeiten', fertig: 'Fertig bearbeitet', spontaneSzene: 'Spontane Szene', spontanTitel: 'Titel der neuen Szene', anlegen: 'Anlegen',
    spontan: 'spontan', vorschlag: 'Vorschläge, wie es weitergehen kann', jederzeit: 'Die Spieler entscheiden: Jede Szene ist jederzeit über „Szene wechseln“ erreichbar.',
    freieProbe: 'Freie Probe', freieProbeTitel: 'Freie Probe (nicht geplant)', inSzene: 'In diese Szene übernehmen', uebernommen: 'In die Szene übernommen.',
    nscSpontan: 'Spontaner NSC', nscName: 'Name', nscRolle: 'Rolle', nscNeu: 'Neuer NSC', freierGegner: 'Freier Kämpfer', gegnerName: 'Name',
    seite: 'Seite', gegner: 'Gegner', neutral: 'neutral', heldSeite: 'Held', kopie: 'Kopie', werte: 'Werte', lpMax: 'LeP max', aktuell: 'aktuell',
    quests: 'Quests', keineQuest: 'Noch keine Quest.', questNeu: 'Neue Quest', ziel: 'Neues Ziel', zielHinzu: 'Ziel hinzufügen', offen: 'offen', aktiv: 'aktiv', erledigt: 'erledigt', gescheitert: 'gescheitert',
    kaempferVerwalten: 'Kämpfer hinzufügen', spielabend: 'Spielabend',
  },
  en: {
    titel: 'Game table', keinAbenteuer: 'Choose an adventure first (Adventure area).', starten: 'Start game session',
    bereit: 'Ready for the next session. The app quietly records what happens; you fill the logbook afterwards.',
    laeuft: 'Session running · {dauer}', beenden: 'End session', wirklich: 'Really end?', notiz: 'Quick note (N)', notieren: 'Note',
    szene: 'Scene {nr} of {n}', keineSzene: 'This adventure has no scene yet.', vorlesetext: 'Read-aloud text', lesemodus: 'Reading mode', schliessen: 'Close',
    proben: 'Checks in this scene', wennEsHaengt: 'If the players get stuck', geheim: 'Secret · GM only', beteiligte: 'Involved', szeneWaehlen: 'Change scene',
    probeFuer: 'Check: {name}', held: 'Hero', ohneHeld: 'no hero (enter values)', fw: 'SR', mod: 'Modifier', modFehlt: 'Modifier missing in the scene, 0 assumed.',
    wuerfe: 'Roll 3d20 and enter', wurf: 'Roll', eintragen: 'Add to record', eingetragen: 'Recorded.', bonus: 'Bonus', modus: 'Rolls',
    normal: 'normal', vorteil: 'advantage', nachteil: 'disadvantage', sg: 'DC', sgFehlt: 'DC missing in the scene.', gesamt: 'Total', erfolg: 'Success', misserfolg: 'Failure',
    gelungen: 'Success', misslungen: 'Failure', 'kritischer-erfolg': 'Critical success', 'spektakulaerer-erfolg': 'Spectacular success', patzer: 'Botch',
    'spektakulaerer-patzer': 'Spectacular botch', qs: 'QL {qs}', fpUebrig: '{fp} SP left',
    kampf: 'Combat · round {runde}', keinKampf: 'No combat.', kampfBeginnen: 'Start combat', begegnung: 'Encounter', nurHelden: 'heroes only, add enemies afterwards',
    naechster: 'Next turn', ersteRunde: 'Begin first round', initiativeVorbereiten: 'Enter initiative, then begin the first round.', kampfEnde: 'End combat', amZug: 'acts now', iniFehlt: 'INI missing: roll and enter', ini: 'INI',
    lp: 'LP', ap: 'AE/KP', rs: 'PRO', schaden: 'DP', lpDnd: 'HP', rsDnd: 'AC', schadenDnd: 'DMG', lpMaxDnd: 'max HP', treffer: 'Hit', heilung: 'Heal', rsIgnorieren: 'ignore PRO', schmerz: 'Pain {n}', besiegt: 'down',
    zustand: 'Condition', runden: 'rds', hinzu: 'Add', kaempferHinzu: 'Add enemy', entfernen: 'Remove', sp: '{sp} DP',
    'kampf-start': 'Combat', geheimZeigen: 'Show secrets', geheimVerbergen: 'Hide secrets',
    bearbeiten: 'Edit scene', fertig: 'Done editing', spontaneSzene: 'Improvised scene', spontanTitel: 'Title of the new scene', anlegen: 'Create',
    spontan: 'improvised', vorschlag: 'Suggestions for what could come next', jederzeit: 'The players decide: every scene can be reached at any time via “Change scene”.',
    freieProbe: 'Free check', freieProbeTitel: 'Free check (not planned)', inSzene: 'Add to this scene', uebernommen: 'Added to the scene.',
    nscSpontan: 'Improvised NPC', nscName: 'Name', nscRolle: 'Role', nscNeu: 'New NPC', freierGegner: 'Free combatant', gegnerName: 'Name',
    seite: 'Side', gegner: 'enemy', neutral: 'neutral', heldSeite: 'hero', kopie: 'Copy', werte: 'Stats', lpMax: 'max LP', aktuell: 'current',
    quests: 'Quests', keineQuest: 'No quest yet.', questNeu: 'New quest', ziel: 'New objective', zielHinzu: 'Add objective', offen: 'open', aktiv: 'active', erledigt: 'done', gescheitert: 'failed',
    kaempferVerwalten: 'Add combatants', spielabend: 'Game session',
  },
};
type Lx = (typeof L)['de'];

export function SpieltischView() {
  const l = useT(L);
  const { abenteuerId } = useApp();
  const abenteuer = useDoc<Abenteuer>(abenteuerId);
  const sitzung = useAktiveSitzung(abenteuerId);
  const szenen = useSzenen(abenteuerId);
  if (abenteuerId && abenteuer === undefined) return <ViewLoading title={l.titel} />;
  if (!abenteuer) return <><header className="page-header"><h1>{l.titel}</h1></header><p className="panel muted">{l.keinAbenteuer}</p></>;
  if (!sitzung) {
    return (
      <>
        <header className="page-header">
          <div className="page-heading-copy">
            <p className="eyebrow">{abenteuer.data.name}</p>
            <h1>{l.titel}</h1>
            <p className="muted">{l.bereit}</p>
          </div>
          <div className="page-actions">
            <button type="button" className="primary" onClick={() => void sitzungStarten(abenteuer, szenen[0]?.id ?? null)}>{l.starten}</button>
          </div>
        </header>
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
  const { go } = useApp();
  const szenen = useSzenen(abenteuer.id);
  const [jetzt, setJetzt] = useState(Date.now());
  const [notiz, setNotiz, clearNotiz] = useDraft(`${sitzung.id}/spieltisch/notiz`);
  const notizSubmit = useDraftSubmit();
  const notizRef = useRef<HTMLInputElement>(null);
  const [bearbeiten, setBearbeiten] = useState(false);
  const [lesen, setLesen] = useState(false);
  const [spontanTitel, setSpontanTitel, clearSpontanTitel] = useDraft(`${abenteuer.id}/spieltisch/neue-szene`);
  const szeneSubmit = useDraftSubmit();
  // Gerade angelegte Szene: bis sie in der Liste auftaucht, keine andere Szene ersatzweise zeigen.
  const [erwartet, setErwartet] = useState<string | null>(null);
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
  useEffect(() => {
    if (erwartet && szenen.some((x) => x.id === erwartet)) setErwartet(null);
  }, [erwartet, szenen]);
  const s = sitzung.data;
  const gefunden = szenen.find((x) => x.id === s.aktuelleSzeneId);
  const wartet = erwartet !== null && !szenen.some((x) => x.id === erwartet);
  const aktuell = wartet ? null : (gefunden ?? szenen[0] ?? null);

  const notieren = async () => {
    const text = notiz.trim();
    if (!text) return;
    await updateData<Sitzung>(sitzung.id, (x) => ({ ...x, ereignisse: [...x.ereignisse, ereignis('notiz', text, aktuell?.id)] }));
    clearNotiz(notiz);
  };
  const szeneWechseln = (id: string) => {
    const z = szenen.find((x) => x.id === id);
    if (!z) return;
    setBearbeiten(false);
    setLesen(false);
    void updateData<Sitzung>(sitzung.id, (x) => ({
      ...x,
      aktuelleSzeneId: id,
      besuchteSzenen: x.besuchteSzenen.includes(id) ? x.besuchteSzenen : [...x.besuchteSzenen, id],
      ereignisse: [...x.ereignisse, ereignis('szene', z.data.titel, id)],
    }));
  };
  // Die Spieler gehen woanders hin: neue Szene in Sekunden anlegen, mit der aktuellen verknüpfen und direkt bearbeiten.
  const spontaneSzene = async () => {
    const titel = spontanTitel.trim();
    if (!titel) return;
    const id = newId('szene');
    const db = store;
    setErwartet(id);
    const nr = Math.max(0, ...szenen.map((x) => x.data.nr)) + 1;
    try {
      await db.transaction('rw', db.docs, async () => {
        await db.saveDoc({ id, type: 'szene', parentId: abenteuer.id, system: abenteuer.data.system, deleted: false, data: SzeneSchema.parse({ titel, nr }) });
        if (aktuell) await db.updateDoc(aktuell.id, (data) => {
          const d = data as unknown as Szene;
          return d.ausgaenge.includes(id) ? data : { ...data, ausgaenge: [...d.ausgaenge, id] };
        });
        await db.updateDoc(sitzung.id, (data) => {
          const x = data as unknown as Sitzung;
          return { ...data, aktuelleSzeneId: id, besuchteSzenen: [...x.besuchteSzenen, id], ereignisse: [...x.ereignisse, ereignis('szene', `${titel} (${l.spontan})`, id)] };
        });
      });
    } catch (error) { setErwartet(null); throw error; }
    clearSpontanTitel(spontanTitel);
    setBearbeiten(true);
  };
  const beenden = async () => {
    const db = store;
    await stopRecording(sitzung.id);
    await sitzungBeenden(sitzung.id, db);
    go('logbuch');
  };

  return (
    <>
      <header className="page-header">
        <div className="page-heading-copy">
          <p className="eyebrow">{abenteuer.data.name} · {l.spielabend}</p>
          <h1>{l.titel}</h1>
          <p className="muted">{fmt(l.laeuft, { dauer: dauer(s.start, jetzt) })}</p>
        </div>
        <div className="page-actions">
          {aktuell && (
            <button type="button" aria-pressed={bearbeiten} className={bearbeiten ? 'primary' : 'quiet-action'} onClick={() => { setBearbeiten(!bearbeiten); setLesen(false); }}>
              {bearbeiten ? l.fertig : l.bearbeiten}
            </button>
          )}
          {aktuell?.data.vorlesetext && !bearbeiten && <button type="button" className="primary" onClick={() => setLesen(true)}>{l.lesemodus}</button>}
        </div>
      </header>
      <div className="row cockpit-leiste session-toolbar">
        <form className="row session-note" onSubmit={(e) => { e.preventDefault(); void notizSubmit.run(notieren); }}>
          <input ref={notizRef} aria-label={l.notiz} placeholder={l.notiz} value={notiz} onChange={(e) => setNotiz(e.target.value)} />
          <button type="submit" disabled={!notiz.trim() || notizSubmit.busy}>{l.notieren}</button>
        </form>
        <AufnahmeKnopf sitzung={sitzung} />
        <ConfirmButton label={l.beenden} confirm={l.wirklich} onConfirm={beenden} />
      </div>
      {notizSubmit.error && <p className="error" role="alert">{notizSubmit.error}</p>}
      {lesen && aktuell?.data.vorlesetext && (
        <div className="lesemodus" role="dialog" aria-modal="true" aria-label={l.lesemodus}>
          <p className="prose">{aktuell.data.vorlesetext}</p>
          <button type="button" className="primary" autoFocus onClick={() => setLesen(false)}>{l.schliessen}</button>
        </div>
      )}
      <div className="cockpit">
        <div className="cockpit-main">
          {wartet ? (
            <p className="panel muted">…</p>
          ) : aktuell && bearbeiten ? (
            <SzeneBearbeiten szene={aktuell} abenteuer={abenteuer} />
          ) : aktuell ? (
            <SzeneAmTisch key={aktuell.id} szene={aktuell} nr={szenen.indexOf(aktuell) + 1} szenen={szenen} abenteuer={abenteuer} sitzung={sitzung} onWechsel={szeneWechseln} l={l} />
          ) : (
            <p className="panel muted">{l.keineSzene}</p>
          )}
          <details className="table-disclosure szene-werkzeug">
            <summary>{l.spontaneSzene}</summary>
            <form className="row" onSubmit={(e) => { e.preventDefault(); void szeneSubmit.run(spontaneSzene); }}>
              <input className="grow" aria-label={l.spontanTitel} placeholder={l.spontanTitel} value={spontanTitel} onChange={(e) => setSpontanTitel(e.target.value)} />
              <button type="submit" disabled={!spontanTitel.trim() || szeneSubmit.busy}>{l.anlegen}</button>
            </form>
            {szeneSubmit.error && <p className="error" role="alert">{szeneSubmit.error}</p>}
          </details>
        </div>
        <div className="cockpit-seite">
          <KampfTracker abenteuer={abenteuer} sitzung={sitzung} szeneId={aktuell?.id ?? null} l={l} />
          <QuestsAmTisch abenteuer={abenteuer} sitzung={sitzung} l={l} />
          <KameraAmTisch sitzungId={sitzung.id} />
        </div>
      </div>
    </>
  );
}

/** Die Kamera läuft weiter, während der SL direkt am Tisch Werte kontrolliert. */
function KameraAmTisch({ sitzungId }: { sitzungId: string }) {
  const { locale } = useApp();
  const [db] = useState(() => store);
  const kamera = useKamera();
  const anzahl = kamera.konto === db.name ? kamera.wuerfe.filter((w) => !w.sitzungId || w.sitzungId === sitzungId).length : 0;
  if (!anzahl) return null;
  return (
    <details className="panel table-disclosure no-print">
      <summary>{locale === 'de' ? 'Kamerawürfe prüfen' : 'Review camera rolls'} ({anzahl})</summary>
      <KameraWurfProtokoll sitzungId={sitzungId} />
    </details>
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
  const [frei, setFrei] = useState<'waehlen' | Probe | null>(null);
  const [geheim, setGeheim] = useState(true);
  const [nscName, setNscName, clearNscName] = useDraft(`${szene.id}/neuer-nsc/name`);
  const [nscRolle, setNscRolle, clearNscRolle] = useDraft(`${szene.id}/neuer-nsc/rolle`);
  const nscSubmit = useDraftSubmit();
  const nscSpontan = async () => {
    const name = nscName.trim();
    if (!name) return;
    const id = newId('nsc');
    const db = store;
    await db.transaction('rw', db.docs, async () => {
      await db.saveDoc({ id, type: 'nsc', parentId: abenteuer.id, system: abenteuer.data.system, deleted: false, data: NscSchema.parse({ name, rolle: nscRolle.trim() }) });
      await db.updateDoc(szene.id, (data) => ({ ...data, beteiligte: [...(data as unknown as Szene).beteiligte, { art: 'nsc', ref: id, name, notiz: '' }] }));
      await db.updateDoc(sitzung.id, (data) => ({ ...data, ereignisse: [...(data as unknown as Sitzung).ereignisse, ereignis('notiz', `${l.nscSpontan}: ${name}${nscRolle.trim() ? ` (${nscRolle.trim()})` : ''}`, szene.id)] }));
    });
    clearNscName(nscName);
    clearNscRolle(nscRolle);
  };
  const ausgaenge = d.ausgaenge.map((id) => szenen.find((s) => s.id === id)).filter(Boolean) as typeof szenen;

  return (
    <article className="panel szene-tisch">
      <div className="row scene-heading">
        <span className="eyebrow grow">{fmt(l.szene, { nr, n: szenen.length })}{d.ort ? ` · ${d.ort}` : ''}</span>
        <label className="field">
          {l.szeneWaehlen}
          <select value={szene.id} onChange={(e) => onWechsel(e.target.value)}>
            {szenen.map((s, i) => <option key={s.id} value={s.id}>{i + 1} · {s.data.titel}</option>)}
          </select>
        </label>
      </div>
      <h2 className="szene-titel">{d.titel}</h2>
      {d.vorlesetext && (
        <section className="vorlesen">
          <span className="label">{l.vorlesetext}</span>
          <p className="prose">{d.vorlesetext}</p>
        </section>
      )}
      {d.wasPassiert && <p className="prose">{mitVerweisen(d.wasPassiert, nscs)}</p>}

      <section className="scene-section">
        <span className="label">{l.proben}</span>
        <div className="row" style={{ gap: 8, marginTop: 6 }}>
          {d.proben.map((p) => {
            const wert = p.system === 'dsa5' ? (p.mod === null ? null : p.mod === 0 ? '±0' : p.mod > 0 ? `+${p.mod}` : `−${-p.mod}`) : p.sg === null ? null : `${l.sg} ${p.sg}`;
            return (
              <button key={p.id} type="button" className={`probe-chip${wert === null ? ' fehlt' : ''}`} aria-pressed={probe?.id === p.id} onClick={() => { setFrei(null); setProbe(probe?.id === p.id ? null : p); }}>
                {p.name} · {p.system === 'dsa5' ? p.probe.join('/') : p.attribut.toUpperCase()} · {wert ?? (p.system === 'dsa5' ? l.modFehlt.split(',')[0] : l.sgFehlt)}
              </button>
            );
          })}
          <button type="button" className="probe-chip frei" aria-pressed={frei !== null} onClick={() => { setProbe(null); setFrei(frei ? null : 'waehlen'); }}>{l.freieProbe}</button>
        </div>
        {probe && <ProbeAuswerten key={probe.id} probe={probe} abenteuer={abenteuer} sitzung={sitzung} szeneId={szene.id} l={l} />}
        {frei === 'waehlen' && (
          <div className="probe-panel">
            <strong>{l.freieProbeTitel}</strong>
            <ProbeWaehlen system={abenteuer.data.system} onProbe={(p) => setFrei(p.system === 'dsa5' && p.mod === null ? { ...p, mod: 0 } : p)} />
          </div>
        )}
        {frei && frei !== 'waehlen' && (
          <ProbeAuswerten key={frei.id} probe={frei} abenteuer={abenteuer} sitzung={sitzung} szeneId={szene.id} l={l}
            onUebernehmen={() => {
              void updateData<Szene>(szene.id, (x) => (x.proben.some((y) => y.id === frei.id) ? x : { ...x, proben: [...x.proben, frei] }));
              setFrei(null);
              setProbe(frei);
            }} />
        )}
      </section>

      {d.wennEsHaengt && <section className="hint-box"><span className="label">{l.wennEsHaengt}</span><p style={{ margin: '4px 0 0' }}>{mitVerweisen(d.wennEsHaengt, nscs)}</p></section>}
      {d.geheim && (
        <section className="geheim-box">
          <div className="row"><span className="label grow">{l.geheim}</span><button type="button" onClick={() => setGeheim(!geheim)}>{geheim ? l.geheimVerbergen : l.geheimZeigen}</button></div>
          {geheim && <p style={{ margin: '4px 0 0' }}>{d.geheim}</p>}
        </section>
      )}
      <section className="scene-section">
        <span className="label">{l.beteiligte}</span>
        {d.beteiligte.length > 0 && (
          <p style={{ margin: '4px 0 0' }}>
            {d.beteiligte.map((b) => {
              const n = b.art === 'nsc' ? nscs.find((x) => x.id === b.ref) : undefined;
              return `${b.name}${n?.data.rolle ? ` (${n.data.rolle})` : ''}`;
            }).join(' · ')}
          </p>
        )}
        <details className="table-disclosure">
          <summary>{l.nscSpontan}</summary>
          <form className="row" onSubmit={(e) => { e.preventDefault(); void nscSubmit.run(nscSpontan); }}>
            <input aria-label={`${l.nscSpontan}: ${l.nscName}`} placeholder={l.nscName} value={nscName} onChange={(e) => setNscName(e.target.value)} />
            <input aria-label={`${l.nscSpontan}: ${l.nscRolle}`} placeholder={l.nscRolle} value={nscRolle} onChange={(e) => setNscRolle(e.target.value)} />
            <button type="submit" disabled={!nscName.trim() || nscSubmit.busy}>{l.nscNeu}</button>
          </form>
          {nscSubmit.error && <p className="error" role="alert">{nscSubmit.error}</p>}
        </details>
      </section>
      <section className="scene-section scene-exits">
        <span className="label">{l.vorschlag}</span>
        {ausgaenge.length > 0 && (
          <div className="row" style={{ marginTop: 6 }}>
            {ausgaenge.map((a) => <button key={a.id} type="button" className="quiet-action" onClick={() => onWechsel(a.id)}>{szenen.indexOf(a) + 1} · {a.data.titel}</button>)}
          </div>
        )}
        <p className="muted" style={{ margin: '6px 0 0', fontSize: 14 }}>{l.jederzeit}</p>
      </section>
    </article>
  );
}

// ------------------------------------------------------------------ Proben-Spickzettel

function ProbeAuswerten({ probe, abenteuer, sitzung, szeneId, l, onUebernehmen }: {
  probe: Probe;
  abenteuer: Doc<Abenteuer>;
  sitzung: Doc<Sitzung>;
  szeneId: string;
  l: Lx;
  onUebernehmen?(): void;
}) {
  const [eingetragen, setEingetragen] = useState(false);
  const log = (text: string) => {
    void updateData<Sitzung>(sitzung.id, (x) => ({ ...x, ereignisse: [...x.ereignisse, ereignis('probe', text, szeneId)] }));
    setEingetragen(true);
  };
  return (
    <div className="probe-panel" aria-label={fmt(l.probeFuer, { name: probe.name })}>
      <strong>{fmt(l.probeFuer, { name: probe.name })}{probe.system === 'dsa5' && probe.anwendung ? ` (${probe.anwendung})` : ''}</strong>
      {probe.url && <a href={probe.url} target="_blank" rel="noreferrer" style={{ marginLeft: 8 }}>Regel</a>}
      {onUebernehmen && <button type="button" className="mini-text" style={{ marginLeft: 8 }} onClick={onUebernehmen}>{l.inSzene}</button>}
      {probe.system === 'dsa5' ? <Dsa5Probe probe={probe} abenteuer={abenteuer} sitzungId={sitzung.id} l={l} onLog={log} /> : <DndProbe probe={probe} abenteuer={abenteuer} sitzungId={sitzung.id} l={l} onLog={log} />}
      {eingetragen && <span className="ok" role="status">{l.eingetragen}</span>}
    </div>
  );
}

const zahl = (s: string): number | null => (s.trim() === '' || Number.isNaN(Number(s)) ? null : Math.trunc(Number(s)));
const ganzeZahl = (s: string): number | null => s.trim() && Number.isInteger(Number(s)) ? Number(s) : null;

function Dsa5Probe({ probe, abenteuer, sitzungId, l, onLog }: { probe: Extract<Probe, { system: 'dsa5' }>; abenteuer: Doc<Abenteuer>; sitzungId: string; l: Lx; onLog(text: string): void }) {
  const [db] = useState(() => store);
  const { locale } = useApp();
  const helden = useLive(
    async () => (await db.docs.bulkGet(abenteuer.data.heldIds)).filter((d) => d && !d.deleted && d.system === 'dsa5').map((d) => ({ id: d!.id, held: (d!.data as unknown as { held: dsa5.Dsa5Held }).held })),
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
  const [kameraBusy, setKameraBusy] = useState(false);
  // Ersten Helden vorschlagen, aber nur einmal: „ohne Held“ muss wählbar bleiben.
  const vorgeschlagen = useRef(false);
  useEffect(() => {
    if (!vorgeschlagen.current && helden[0]) {
      vorgeschlagen.current = true;
      setHeldId(helden[0].id);
    }
  }, [helden]);

  const talentKey = probe.talentId.split(':').pop();
  const werte = Object.fromEntries(dsa5.DSA5_EIGENSCHAFTEN.map((e) => [e, held ? held.eigenschaften[e] : (zahl(manuell[e] ?? '') ?? 0)])) as dsa5.Eigenschaftswerte;
  const fw = held ? (held.talente.find((t) => t.id === talentKey)?.fw ?? 0) : (zahl(fwManuell) ?? 0);
  const wuerfe = w.map(ganzeZahl);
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
          <select value={heldId} disabled={kameraBusy} onChange={(e) => setHeldId(e.target.value)}>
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
          <input key={i} className="wuerfel" type="number" min={1} max={20} value={x} disabled={kameraBusy} aria-label={`${l.wurf} ${i + 1} (${eig[i]})`}
            onChange={(e) => setW(w.map((y, j) => (j === i ? e.target.value : y)))} />
        ))}
        {ergebnis && (
          <span className={`probe-ergebnis ${ergebnis.gelungen ? 'gut' : 'schlecht'}`} role="status">
            {text}{ergebnis.gelungen ? ` · ${fmt(l.fpUebrig, { fp: ergebnis.fpUebrig })}` : ''}
          </span>
        )}
        {ergebnis && <button type="button" onClick={() => onLog(`${probe.name} (${held?.name ?? '–'}): ${text}`)}>{l.eintragen}</button>}
      </div>
      <KameraWurfAuswahl db={db} sitzungId={sitzungId} verwendung={`${probe.name} · 3W20`} heldId={heldId} heldName={held?.name} onBusyChange={setKameraBusy}
        hinweis={locale === 'de' ? 'Ein bis drei bestätigte W20 füllen die freien Wurffelder von links nach rechts. Vorhandene Werte bleiben erhalten.' : 'One to three confirmed d20s fill empty roll fields from left to right. Existing values are kept.'}
        pruefen={(wurf) => {
          if (!passendeWuerfel(wurf, 'w20', 1, 3)) return locale === 'de' ? 'Für diese Probe werden ein bis drei W20 benötigt.' : 'This check requires one to three d20s.';
          if (wurf.wuerfel.length > w.filter((x) => !x.trim()).length) return locale === 'de' ? 'Nicht genügend freie Wurffelder. Leere die zu ersetzenden Felder zuerst.' : 'Not enough empty roll fields. Clear the fields you want to replace first.';
          return null;
        }}
        onUse={(wurf) => setW((alt) => dsaWerteEinsetzen(alt, wurf.wuerfel))} />
    </div>
  );
}

/** Bonus eines D&D-Helden für eine Probe (Fertigkeit, Rettungswurf oder Attribut). */
function dndBonus(h: dnd2024.DndHeld, probe: Extract<Probe, { system: 'dnd2024' }>): number | null {
  try {
    if (probe.art === 'fertigkeit') return dnd2024.fertigkeitsBonus(h, probe.key);
    const a = probe.key as dnd2024.DndAttribut;
    if (!(a in h.attribute)) return null;
    return probe.art === 'rettungswurf' ? dnd2024.rettungswurfBonus(h, a) : dnd2024.abilityModifier(h.attribute[a]);
  } catch {
    return null;
  }
}

function DndProbe({ probe, abenteuer, sitzungId, l, onLog }: { probe: Extract<Probe, { system: 'dnd2024' }>; abenteuer: Doc<Abenteuer>; sitzungId: string; l: Lx; onLog(text: string): void }) {
  const [db] = useState(() => store);
  const { locale } = useApp();
  const helden = useLive(
    async () => (await db.docs.bulkGet(abenteuer.data.heldIds)).filter((d) => d && !d.deleted && d.system === 'dnd2024').map((d) => ({ id: d!.id, held: (d!.data as unknown as { held: dnd2024.DndHeld }).held })),
    [abenteuer.data.heldIds.join(',')],
    [] as { id: string; held: dnd2024.DndHeld }[],
  );
  const [heldId, setHeldId] = useState('');
  const [bonus, setBonus] = useState('0');
  const waehleHeld = (id: string) => {
    setHeldId(id);
    const h = helden.find((x) => x.id === id)?.held;
    const b = h ? dndBonus(h, probe) : null;
    if (b !== null) setBonus(String(b));
  };
  const vorgeschlagen = useRef(false);
  useEffect(() => {
    if (!vorgeschlagen.current && helden[0]) {
      vorgeschlagen.current = true;
      waehleHeld(helden[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [helden]);
  const heldName = helden.find((x) => x.id === heldId)?.held.name;
  const [modus, setModus] = useState<dnd2024.RollMode>('normal');
  const [sg, setSg] = useState(String(probe.sg ?? ''));
  const [w, setW] = useState(['', '']);
  const [kameraBusy, setKameraBusy] = useState(false);
  const anzahl = modus === 'normal' ? 1 : 2;
  const wuerfe = w.slice(0, anzahl).map(ganzeZahl);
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
        {helden.length > 0 && (
          <label className="field">
            {l.held}
            <select value={heldId} disabled={kameraBusy} onChange={(e) => waehleHeld(e.target.value)}>
              {helden.map((h) => <option key={h.id} value={h.id}>{h.held.name}</option>)}
              <option value="">{l.ohneHeld}</option>
            </select>
          </label>
        )}
        <label className="field" style={{ width: 90 }}>{l.bonus}<input type="number" value={bonus} onChange={(e) => setBonus(e.target.value)} /></label>
        <label className="field" style={{ width: 90 }}>{l.sg}<input type="number" value={sg} onChange={(e) => setSg(e.target.value)} /></label>
        <label className="field">
          {l.modus}
          <select value={modus} disabled={kameraBusy} onChange={(e) => setModus(e.target.value as dnd2024.RollMode)}>
            <option value="normal">{l.normal}</option>
            <option value="vorteil">{l.vorteil}</option>
            <option value="nachteil">{l.nachteil}</option>
          </select>
        </label>
      </div>
      <div className="row">
        <span>d20:</span>
        {Array.from({ length: anzahl }, (_, i) => (
          <input key={i} className="wuerfel" type="number" min={1} max={20} value={w[i]} disabled={kameraBusy} aria-label={`${l.wurf} ${i + 1}`} onChange={(e) => setW(w.map((y, j) => (j === i ? e.target.value : y)))} />
        ))}
        {ergebnis && (
          <span className={`probe-ergebnis ${ergebnis.erfolg ? 'gut' : 'schlecht'}`} role="status">
            {l.gesamt} {ergebnis.gesamt} · {ergebnis.erfolg ? l.erfolg : l.misserfolg}
          </span>
        )}
        {ergebnis && <button type="button" onClick={() => onLog(`${probe.name}${heldName ? ` (${heldName})` : ''}: ${ergebnis!.gesamt} vs. ${l.sg} ${ziel} · ${ergebnis!.erfolg ? l.erfolg : l.misserfolg}`)}>{l.eintragen}</button>}
      </div>
      <KameraWurfAuswahl db={db} sitzungId={sitzungId} verwendung={`${probe.name} · ${l[modus]}`} heldId={heldId} heldName={heldName} onBusyChange={setKameraBusy}
        ersetztVorhandene={w.slice(0, anzahl).some((x) => !!x.trim())}
        pruefen={(wurf) => passendeWuerfel(wurf, 'w20', anzahl) ? null : locale === 'de' ? `Für ${l[modus]} werden genau ${anzahl} W20 benötigt.` : `${l[modus]} requires exactly ${anzahl} d20 roll(s).`}
        onUse={(wurf) => setW([String(wurf.wuerfel[0]!.wert), wurf.wuerfel[1] ? String(wurf.wuerfel[1].wert) : ''])} />
    </div>
  );
}

// ------------------------------------------------------------------ Kampf-Tracker

function KampfTracker({ abenteuer, sitzung, szeneId, l: lAlle }: { abenteuer: Doc<Abenteuer>; sitzung: Doc<Sitzung>; szeneId: string | null; l: Lx }) {
  const [db] = useState(() => store);
  const kampf = sitzung.data.kampf;
  const system = abenteuer.data.system;
  // Begriffe des jeweiligen Systems: DSA5 LeP/RS/TP, D&D TP/RK/Schaden.
  const l: Lx = system === 'dnd2024' ? { ...lAlle, lp: lAlle.lpDnd, rs: lAlle.rsDnd, schaden: lAlle.schadenDnd, lpMax: lAlle.lpMaxDnd } : lAlle;
  const begegnungen = useDocs<Begegnung>('begegnung', abenteuer.id);
  const passend = useMemo(() => [...begegnungen].sort((a, b) => Number(b.data.szeneId === szeneId) - Number(a.data.szeneId === szeneId)), [begegnungen, szeneId]);
  const [wahl, setWahl] = useState('');
  const [problem, setProblem] = useState('');
  const { locale } = useApp();
  const [frei, setFrei, clearFrei] = useDraftFields(`${sitzung.id}/neuer-kaempfer`, { name: '', lp: '', rs: '' });
  const freiSubmit = useDraftSubmit();

  const setKampf = (fn: (k: Kampf) => Kampf, log?: ReturnType<typeof ereignis>) =>
    db.updateDoc(sitzung.id, (data) => {
      const x = data as unknown as Sitzung;
      return { ...kampfAendern(x, fn), ereignisse: log ? [...x.ereignisse, log] : x.ereignisse };
    });

  if (!kampf) {
    const beginnen = async () => {
      const db = store;
      const b = begegnungen.find((x) => x.id === wahl);
      let gegner: Kaempfer[];
      try { gegner = b ? await gegnerAusBegegnung(b.data, db) : []; }
      catch (error) { setProblem(error instanceof Error ? error.message : String(error)); return; }
      const kaempfer = [...(await heldenKaempfer(abenteuer.data, db)), ...gegner];
      await kampfStarten(sitzung.id, kaempfer, b?.id ?? null, b?.data.name ?? l['kampf-start'], db);
    };
    return (
      <aside className="panel kampf">
        <div className="combat-heading">
          <h2>{l['kampf-start']}</h2>
          <p className="muted">{l.keinKampf}</p>
        </div>
        <label className="field">
          {l.begegnung}
          <select value={wahl} onChange={(e) => { setWahl(e.target.value); setProblem(''); }}>
            <option value="">{l.nurHelden}</option>
            {passend.map((b) => <option key={b.id} value={b.id}>{b.data.name}</option>)}
          </select>
        </label>
        {problem && <p role="alert" className="error">{locale === 'de' ? 'Unter Begegnungen die Gegnerwerte prüfen' : 'Check enemy stats in Encounters'} · {problem}</p>}
        <button type="button" className="primary" onClick={() => void beginnen()}>{l.kampfBeginnen}</button>
      </aside>
    );
  }

  const order = nachInitiative(kampf.kaempfer);
  const amZug = kampf.phase === 'initiative' ? undefined : order[kampf.amZug];
  const aendern = (id: string, fn: (k: Kaempfer) => Kaempfer) => setKampf((k) => ({ ...k, kaempfer: k.kaempfer.map((x) => (x.id === id ? fn(x) : x)) }));
  // Erst vorbereiten, danach den aktiven Kämpfer bei späteren Änderungen beibehalten.
  const iniSetzen = (id: string, ini: number | null) =>
    setKampf((k) => initiativeSetzen(k, id, ini));

  return (
    <aside className="panel kampf" aria-label={fmt(l.kampf, { runde: kampf.runde })}>
      <div className="combat-heading">
        <h2>{fmt(l.kampf, { runde: kampf.runde })}</h2>
        <button type="button" className="primary" disabled={!kampf.kaempfer.some((k) => !k.besiegt)} onClick={() => setKampf((k) => naechsterZug(k))}>{kampf.phase === 'initiative' ? l.ersteRunde : l.naechster}</button>
      </div>
      {kampf.phase === 'initiative' && <p className="muted">{l.initiativeVorbereiten}</p>}
      <ol className="kaempfer-liste">
        {order.map((k) => (
          <KaempferZeile key={k.id} k={k} system={system} sitzungId={sitzung.id} dran={amZug?.id === k.id} l={l}
            onIni={(v) => iniSetzen(k.id, v)}
            onChange={(fn) => aendern(k.id, fn)}
            onTreffer={(wert, ohneRs) => trefferAnwenden(sitzung.id, k.id, system, wert, ohneRs, db)}
            onAngriffLog={(text) => setKampf((x) => x, ereignis('probe', text))}
            onCopy={() => setKampf((x) => {
              const original = x.kaempfer.find((y) => y.id === k.id);
              if (!original) return x;
              const name = original.name.replace(/ \d+$/, '');
              const gleich = x.kaempfer.filter((y) => y.name.replace(/ \d+$/, '') === name).length;
              return { ...x, kaempfer: [...x.kaempfer, kaempferKopieren(original, crypto.randomUUID(), `${name} ${gleich + 1}`)] };
            })}
            onRemove={() => setKampf((x) => kaempferEntfernen(x, k.id))} />
        ))}
      </ol>
      <details className="table-disclosure combat-tools">
        <summary>{l.kaempferVerwalten}</summary>
        <GegnerAuswahl system={system} label={l.kaempferHinzu} onPick={(e, werte) => {
          const neu = kaempferAusEintrag(werte ? { ...e, data: werte } : e, e.name);
          void setKampf(x => ({ ...x, kaempfer: [...x.kaempfer, neu] }));
        }} />
        <form className="row" style={{ gap: 6 }} aria-label={l.freierGegner} onSubmit={(e) => {
          e.preventDefault();
          const name = frei.name.trim();
          const lp = zahl(frei.lp);
          if (!name || lp === null || lp < 1) return;
          const neu: Kaempfer = { id: crypto.randomUUID(), name, seite: 'gegner', ref: null, ini: null, iniBasis: 0, lp, lpMax: lp, ap: null, apMax: null, rs: zahl(frei.rs) ?? 0, zustaende: [], besiegt: false };
          void freiSubmit.run(async () => { await setKampf((x) => ({ ...x, kaempfer: [...x.kaempfer, neu] })); clearFrei(frei); });
        }}>
          <input aria-label={`${l.freierGegner}: ${l.gegnerName}`} placeholder={`${l.freierGegner}: ${l.gegnerName}`} value={frei.name} onChange={(e) => setFrei({ ...frei, name: e.target.value })} style={{ flex: '1 1 140px' }} />
          <input aria-label={`${l.freierGegner}: ${l.lp}`} type="number" placeholder={l.lp} value={frei.lp} onChange={(e) => setFrei({ ...frei, lp: e.target.value })} style={{ width: 70 }} />
          <input aria-label={`${l.freierGegner}: ${l.rs}`} type="number" placeholder={l.rs} value={frei.rs} onChange={(e) => setFrei({ ...frei, rs: e.target.value })} style={{ width: 60 }} />
          <button type="submit" disabled={!frei.name.trim() || !(zahl(frei.lp) ?? 0) || freiSubmit.busy}>{l.hinzu}</button>
        </form>
        {freiSubmit.error && <p className="error" role="alert">{freiSubmit.error}</p>}
      </details>
      <ConfirmButton label={l.kampfEnde} confirm={l.wirklich} onConfirm={() => void updateData<Sitzung>(sitzung.id, (x) => ({
        ...kampfAbschliessen(x, new Date().toISOString()),
        ereignisse: [...x.ereignisse, ereignis('kampf-ende', `${l['kampf-start']}: ${x.kampf?.runde ?? 0} KR; ${(x.kampf?.kaempfer ?? []).filter((y) => y.besiegt).map((y) => y.name).join(', ')}`)],
      }))} />
    </aside>
  );
}

function KaempferZeile({ k, system, sitzungId, dran, l, onIni, onChange, onTreffer, onAngriffLog, onRemove, onCopy }: {
  k: Kaempfer;
  system: SystemId;
  sitzungId: string;
  dran: boolean;
  l: Lx;
  onIni(v: number | null): void;
  onChange(fn: (k: Kaempfer) => Kaempfer): void;
  onTreffer(wert: number, ohneRs: boolean): Promise<TrefferErgebnis>;
  onAngriffLog(text: string): void;
  onRemove(): void;
  onCopy(): void;
}) {
  const [db] = useState(() => store);
  const { locale } = useApp();
  const [wert, setWert] = useState('');
  const [schadensMod, setSchadensMod] = useState('0');
  const [schadensWuerfel, setSchadensWuerfel] = useState<WurfWert[] | null>(null);
  const [kameraBusy, setKameraBusy] = useState(false);
  const [ohneRs, setOhneRs] = useState(false);
  const [zustand, setZustand] = useState('');
  const [runden, setRunden] = useState('');
  const [letzter, setLetzter] = useState<string | null>(null);
  const [trefferBusy, setTrefferBusy] = useState(false);
  const trefferLaeuft = useRef(false);
  const [trefferFehler, setTrefferFehler] = useState<string | null>(null);
  const [offen, setOffen] = useState(false);
  const schmerz = system === 'dsa5' ? dsa5.schmerzstufe(Math.max(0, k.lp), k.lpMax) : 0;
  const prozent = Math.max(0, Math.min(100, (k.lp / Math.max(1, k.lpMax)) * 100));

  const treffer = async () => {
    const v = zahl(wert);
    if (v === null || trefferLaeuft.current) return;
    trefferLaeuft.current = true;
    setTrefferBusy(true);
    setTrefferFehler(null);
    setLetzter(null);
    try {
      const r = await onTreffer(v, ohneRs);
      setLetzter(system === 'dsa5' ? `${v} TP − RS ${r.rs} → ${fmt(l.sp, { sp: r.abzug })}` : `−${r.abzug}`);
      setWert((aktuell) => aktuell === wert ? '' : aktuell);
      setSchadensWuerfel((aktuell) => aktuell === schadensWuerfel ? null : aktuell);
    } catch (error) {
      setTrefferFehler(error instanceof Error ? error.message : String(error));
    } finally {
      trefferLaeuft.current = false;
      setTrefferBusy(false);
    }
  };
  const heilenKlick = () => {
    const v = zahl(wert);
    if (v === null) return;
    onChange((x) => heilen(x, v));
    setLetzter(`+${v}`);
    setWert('');
    setSchadensWuerfel(null);
  };

  return (
    <li className={`kaempfer ${k.seite}${dran ? ' dran' : ''}${k.besiegt ? ' besiegt' : ''}`} aria-current={dran ? 'true' : undefined}>
      <div className="row" style={{ gap: 8 }}>
        <label className="ini-feld">
          <span className="sr-only">{l.ini} {k.name}</span>
          <LiveInput type="number" value={k.ini ?? ''} disabled={kameraBusy} placeholder="?" onCommit={(v) => onIni(zahl(v))} />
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
      </div>
      {k.zustaende.length > 0 && (
        <ul className="tag-liste">
          {k.zustaende.map((z, i) => (
            <li key={i}>
              <span>{z.name}{z.runden !== undefined ? ` · ${z.runden} ${l.runden}` : ''}</span>
              <button type="button" className="quiet-action" aria-label={`${z.name} ${l.entfernen}`} onClick={() => onChange((x) => ({ ...x, zustaende: x.zustaende.filter((_, j) => j !== i) }))}>{l.entfernen}</button>
            </li>
          ))}
        </ul>
      )}
      {offen && (
        <div className="kaempfer-aktionen">
          <KameraWurfAuswahl db={db} sitzungId={sitzungId} verwendung={`${l.ini} ${k.name}`} heldId={k.seite === 'held' ? k.ref : null} heldName={k.name} onBusyChange={setKameraBusy}
            hinweis={locale === 'de' ? `${system === 'dsa5' ? 'Ein W6' : 'Ein W20'} wird zur Initiative-Basis ${k.iniBasis} addiert.` : `${system === 'dsa5' ? 'One d6' : 'One d20'} is added to initiative base ${k.iniBasis}.`}
            ersetztVorhandene={k.ini !== null}
            pruefen={(wurf) => passendeWuerfel(wurf, system === 'dsa5' ? 'w6' : 'w20', 1) ? null : locale === 'de' ? `Für Initiative wird genau ein ${system === 'dsa5' ? 'W6' : 'W20'} benötigt.` : `Initiative requires exactly one ${system === 'dsa5' ? 'd6' : 'd20'}.`}
            onSave={async (wurf) => {
              const doc = await db.docs.get(sitzungId);
              if (!doc || doc.deleted || doc.type !== 'sitzung' || doc.data.ende) throw new Error(locale === 'de' ? 'Der Spielabend läuft nicht mehr.' : 'The session is no longer active.');
              const s = doc.data as unknown as Sitzung;
              const kaempfer = s.kampf?.kaempfer.find((x) => x.id === k.id);
              if (!kaempfer) throw new Error(locale === 'de' ? 'Der Kämpfer ist nicht mehr im laufenden Kampf.' : 'The combatant is no longer in the current combat.');
              await db.saveDoc({ ...doc, data: kampfAendern(s, (kampf) => initiativeSetzen(kampf, kaempfer.id, kaempfer.iniBasis + wurf.wuerfel[0]!.wert)) });
            }} />
          <Angriffsprobe k={k} system={system} sitzungId={sitzungId} onLog={onAngriffLog} />
          <div className="row" style={{ gap: 6 }}>
            <input type="number" className="wuerfel" value={wert} disabled={kameraBusy || trefferBusy} onChange={(e) => { setWert(e.target.value); setSchadensWuerfel(null); }} aria-label={`${l.schaden} ${k.name}`} placeholder={l.schaden} />
            <button type="button" disabled={kameraBusy || trefferBusy} onClick={() => void treffer()}>{l.treffer}</button>
            <button type="button" disabled={kameraBusy || trefferBusy} onClick={heilenKlick}>{l.heilung}</button>
            {system === 'dsa5' && (
              <label className="row" style={{ gap: 4, fontSize: 13 }}>
                <input type="checkbox" checked={ohneRs} onChange={(e) => setOhneRs(e.target.checked)} />{l.rsIgnorieren}
              </label>
            )}
            {letzter && <span className="muted" role="status">{letzter}</span>}
            {trefferFehler && <span className="warn-text" role="alert">{trefferFehler}</span>}
          </div>
          <label className="inline-field" style={{ marginTop: 6 }}>
            {locale === 'de' ? 'Schadensmodifikator' : 'Damage modifier'}
            <input type="number" value={schadensMod} disabled={kameraBusy || trefferBusy} aria-label={`${locale === 'de' ? 'Schadensmodifikator' : 'Damage modifier'} ${k.name}`} onChange={(e) => {
              setSchadensMod(e.target.value);
              const mod = ganzeZahl(e.target.value);
              if (schadensWuerfel) setWert(mod === null ? '' : String(Math.max(0, schadensWuerfel.reduce((sum, w) => sum + w.wert, 0) + mod)));
            }} style={{ width: 80 }} />
          </label>
          <KameraWurfAuswahl db={db} sitzungId={sitzungId} verwendung={`${l.schaden} ${k.name}`} onBusyChange={setKameraBusy}
            hinweis={locale === 'de' ? 'Wähle die Schadenswürfel des Angreifers. Ihre Summe plus Modifikator füllt nur das Schadensfeld; „Treffer“ wendet den Schaden an.' : 'Choose the attacker’s damage dice. Their sum plus the modifier only fills the damage field; “Hit” applies the damage.'}
            ersetztVorhandene={!!wert.trim()}
            pruefen={(wurf) => wurf.wuerfel.length && wurf.wuerfel.every((w) => w.art !== 'w10z' && gueltigerWert(w.art, w.wert)) && ganzeZahl(schadensMod) !== null ? null : locale === 'de' ? 'Gültige Schadenswürfel und einen ganzzahligen Modifikator eintragen.' : 'Use valid damage dice and an integer modifier.'}
            onUse={(wurf) => { setSchadensWuerfel(wurf.wuerfel); setWert(String(Math.max(0, wurf.wuerfel.reduce((sum, w) => sum + w.wert, 0) + (ganzeZahl(schadensMod) ?? 0)))); }} />
          <details className="table-disclosure">
            <summary>{l.zustand}</summary>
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
          </details>
          <details className="table-disclosure">
            <summary>{l.werte}</summary>
            <fieldset className="row kaempfer-werte" style={{ gap: 6 }}>
              <legend className="sr-only">{l.werte} {k.name}</legend>
              <LiveInput aria-label={`${l.gegnerName} ${k.name}`} value={k.name} onCommit={(v) => v.trim() && onChange((x) => ({ ...x, name: v }))} style={{ flex: '1 1 120px' }} />
              <label className="inline-field">{l.lp} {l.aktuell}
                <LiveInput type="number" value={k.lp} onCommit={(t) => {
                  const v = zahl(t);
                  if (v !== null) onChange((x) => { const lp = Math.max(system === 'dnd2024' ? 0 : -x.lpMax, Math.min(x.lpMax, v)); return { ...x, lp, besiegt: lp <= 0 }; });
                }} aria-label={`${l.lp} ${l.aktuell} ${k.name}`} />
              </label>
              {k.ap !== null && <label className="inline-field">{l.ap} {l.aktuell}
                <LiveInput type="number" value={k.ap} onCommit={(t) => { const v = zahl(t); if (v !== null) onChange((x) => ({ ...x, ap: Math.max(0, Math.min(x.apMax ?? v, v)) })); }} aria-label={`${l.ap} ${l.aktuell} ${k.name}`} />
              </label>}
              <label className="inline-field">{l.lpMax}
                <LiveInput type="number" value={k.lpMax} onCommit={(t) => { const v = zahl(t); if (v !== null && v > 0) onChange((x) => ({ ...x, lpMax: v, lp: Math.min(x.lp, v) })); }} aria-label={`${l.lpMax} ${k.name}`} />
              </label>
              <label className="inline-field">{l.rs}
                <LiveInput type="number" value={k.rs} onCommit={(t) => { const v = zahl(t); if (v !== null && v >= 0) onChange((x) => ({ ...x, rs: v })); }} aria-label={`${l.rs} ${k.name}`} />
              </label>
              <select value={k.seite} aria-label={`${l.seite} ${k.name}`} onChange={(e) => onChange((x) => ({ ...x, seite: e.target.value as Kaempfer['seite'] }))}>
                <option value="gegner">{l.gegner}</option>
                <option value="neutral">{l.neutral}</option>
                <option value="held">{l.heldSeite}</option>
              </select>
              <button type="button" onClick={onCopy}>{l.kopie}</button>
              <button type="button" className="quiet-action" aria-label={`${k.name} ${l.entfernen}`} onClick={onRemove}>{l.entfernen}</button>
            </fieldset>
          </details>
        </div>
      )}
    </li>
  );
}

const dsa5Roman = (n: number) => ['', 'I', 'II', 'III', 'IV'][n] ?? String(n);

/** Ein Angriff bleibt ein Vorschlag. Trefferpunkte werden über die separate Trefferaktion geändert. */
function Angriffsprobe({ k, system, sitzungId, onLog }: { k: Kaempfer; system: SystemId; sitzungId: string; onLog(text: string): void }) {
  const [db] = useState(() => store);
  const { locale } = useApp();
  const de = locale === 'de';
  const [offen, setOffen] = useState(false);
  const [w, setW] = useState(['', '']);
  const [modus, setModus] = useState<dnd2024.RollMode>('normal');
  const [ziel, setZiel] = useState('');
  const [bonus, setBonus] = useState('0');
  const [eingetragen, setEingetragen] = useState(false);
  const [kameraBusy, setKameraBusy] = useState(false);
  const effectiveMode = system === 'dsa5' ? 'normal' : modus;
  const anzahl = effectiveMode === 'normal' ? 1 : 2;
  const werte = w.slice(0, anzahl).map(ganzeZahl);
  const z = ganzeZahl(ziel), b = ganzeZahl(bonus);
  let text: string | null = null;
  let gelungen = false;
  if (z !== null && b !== null && werte.every((v): v is number => v !== null && v >= 1 && v <= 20)) {
    const raw = d20Wert(werte, effectiveMode);
    if (system === 'dsa5') {
      const r = dsa5.einzelprobe(z, b, raw);
      gelungen = r.gelungen;
      text = `${raw} vs. AT ${z + b} · ${r.gelungen ? (de ? 'Gelungen' : 'Success') : (de ? 'Misslungen' : 'Failure')}`;
      if (r.bestaetigungNoetig) text += de ? ` · ${r.bestaetigungNoetig === 'kritisch' ? 'Kritischer Erfolg' : 'Patzer'}: Bestätigungswurf nötig` : ` · ${r.bestaetigungNoetig === 'kritisch' ? 'Critical success' : 'Botch'}: confirmation roll required`;
    } else {
      const r = dnd2024.d20Test({ kind: 'angriff', wuerfe: werte, modus: effectiveMode, bonus: b, ziel: z });
      gelungen = r.erfolg;
      text = `${r.gesamt} vs. ${de ? 'RK' : 'AC'} ${z} · ${r.kritisch ? (de ? 'Kritischer Treffer' : 'Critical hit') : r.erfolg ? (de ? 'Treffer' : 'Hit') : (de ? 'Verfehlt' : 'Miss')}`;
    }
  }
  const label = `${de ? 'Angriff' : 'Attack'} ${k.name}`;
  return (
    <div style={{ margin: '8px 0' }}>
      <button type="button" className="mini-text" aria-expanded={offen} onClick={() => setOffen(!offen)}>{label}</button>
      {offen && <fieldset style={{ margin: '8px 0', padding: 8 }}>
        <legend>{label}</legend>
        <div className="row" style={{ gap: 8 }}>
          <label className="field" style={{ width: 110 }}>
            {system === 'dsa5' ? 'AT' : de ? 'Ziel-RK' : 'Target AC'}
            <input type="number" value={ziel} aria-label={`${system === 'dsa5' ? 'AT' : de ? 'Ziel-RK' : 'Target AC'} ${k.name}`} onChange={(e) => { setZiel(e.target.value); setEingetragen(false); }} />
          </label>
          <label className="field" style={{ width: 130 }}>
            {system === 'dsa5' ? (de ? 'Modifikator' : 'Modifier') : (de ? 'Angriffsbonus' : 'Attack bonus')}
            <input type="number" value={bonus} aria-label={`${de ? 'Angriffsmodifikator' : 'Attack modifier'} ${k.name}`} onChange={(e) => { setBonus(e.target.value); setEingetragen(false); }} />
          </label>
          {system === 'dnd2024' && <label className="field">
            {de ? 'Angriffswürfe' : 'Attack rolls'}
            <select value={modus} disabled={kameraBusy} aria-label={`${de ? 'Angriffswürfe' : 'Attack rolls'} ${k.name}`} onChange={(e) => { setModus(e.target.value as dnd2024.RollMode); setEingetragen(false); }}>
              <option value="normal">{de ? 'normal' : 'normal'}</option>
              <option value="vorteil">{de ? 'Vorteil' : 'advantage'}</option>
              <option value="nachteil">{de ? 'Nachteil' : 'disadvantage'}</option>
            </select>
          </label>}
          {Array.from({ length: anzahl }, (_, i) => <label key={i} className="field" style={{ width: 70 }}>
            W20 {i + 1}
            <input type="number" min={1} max={20} value={w[i]} disabled={kameraBusy} aria-label={`${label} W20 ${i + 1}`} onChange={(e) => { setW(w.map((x, j) => i === j ? e.target.value : x)); setEingetragen(false); }} />
          </label>)}
        </div>
        <KameraWurfAuswahl db={db} sitzungId={sitzungId} verwendung={`${label} · ${effectiveMode}`} heldId={k.seite === 'held' ? k.ref : null} heldName={k.name} onBusyChange={setKameraBusy}
          ersetztVorhandene={w.slice(0, anzahl).some((x) => !!x.trim())}
          pruefen={(wurf) => passendeWuerfel(wurf, 'w20', anzahl) ? null : de ? `Dieser Angriff benötigt genau ${anzahl} W20.` : `This attack requires exactly ${anzahl} d20 roll(s).`}
          onUse={(wurf) => { setW([String(wurf.wuerfel[0]!.wert), wurf.wuerfel[1] ? String(wurf.wuerfel[1].wert) : '']); setEingetragen(false); }} />
        {text && <div className="row">
          <span className={gelungen ? 'ok' : 'warn-text'} role="status">{text}</span>
          <button type="button" disabled={eingetragen} onClick={() => { onLog(`${label}: ${text}`); setEingetragen(true); }}>{de ? 'Angriff protokollieren' : 'Record attack'}</button>
        </div>}
        <p className="muted" style={{ margin: '6px 0 0' }}>{de ? 'Werte und Modifikatoren sind frei änderbar. Schaden wird separat über „Treffer“ angewendet.' : 'Values and modifiers remain editable. Apply damage separately with “Hit”.'}</p>
      </fieldset>}
    </div>
  );
}

// ------------------------------------------------------------------ Quests am Tisch

const QUEST_STATUS = ['offen', 'aktiv', 'erledigt', 'gescheitert'] as const;

function QuestsAmTisch({ abenteuer, sitzung, l }: { abenteuer: Doc<Abenteuer>; sitzung: Doc<Sitzung>; l: Lx }) {
  const quests = useDocs<Quest>('quest', abenteuer.id);
  const sortiert = useMemo(
    () => [...quests].sort((a, b) => QUEST_STATUS.indexOf(a.data.status === 'aktiv' ? 'offen' : a.data.status) - QUEST_STATUS.indexOf(b.data.status === 'aktiv' ? 'offen' : b.data.status) || a.data.titel.localeCompare(b.data.titel)),
    [quests],
  );
  const [neu, setNeu, clearNeu] = useDraft(`${abenteuer.id}/spieltisch/neue-quest`);
  const questSubmit = useDraftSubmit();
  const log = (text: string, ref: string) => void updateData<Sitzung>(sitzung.id, (x) => ({ ...x, ereignisse: [...x.ereignisse, ereignis('quest', text, ref)] }));
  const anlegen = async () => {
    const titel = neu.trim();
    if (!titel) return;
    const id = newId('quest');
    const db = store;
    await db.transaction('rw', db.docs, async () => {
      await db.saveDoc({ id, type: 'quest', parentId: abenteuer.id, system: abenteuer.data.system, deleted: false, data: QuestSchema.parse({ titel, status: 'aktiv' }) });
      await db.updateDoc(sitzung.id, (data) => ({ ...data, ereignisse: [...(data as unknown as Sitzung).ereignisse, ereignis('quest', `${l.questNeu}: ${titel}`, id)] }));
    });
    clearNeu(neu);
  };
  return (
    <aside className="panel quests-tisch" aria-label={l.quests}>
      <Section title={l.quests}>
        {sortiert.length === 0 && <p className="muted" style={{ margin: 0 }}>{l.keineQuest}</p>}
        <ul className="quest-liste">
          {sortiert.map((q) => <QuestZeile key={q.id} quest={q} l={l} onLog={(t) => log(t, q.id)} />)}
        </ul>
        <details className="table-disclosure">
          <summary>{l.questNeu}</summary>
          <form className="row" aria-label={l.questNeu} onSubmit={(e) => { e.preventDefault(); void questSubmit.run(anlegen); }}>
            <input aria-label={l.questNeu} placeholder={l.questNeu} value={neu} onChange={(e) => setNeu(e.target.value)} style={{ flex: '1 1 160px' }} />
            <button type="submit" disabled={!neu.trim() || questSubmit.busy}>{l.hinzu}</button>
          </form>
          {questSubmit.error && <p className="error" role="alert">{questSubmit.error}</p>}
        </details>
      </Section>
    </aside>
  );
}

function QuestZeile({ quest, l, onLog }: { quest: Doc<Quest>; l: Lx; onLog(text: string): void }) {
  // Lokaler Zustand sofort, gespeichert wird im Hintergrund: Häkchen und Status reagieren ohne Flackern.
  const [d, change, , flush] = useAutosave(quest);
  const [offen, setOffen] = useState(quest.data.status === 'aktiv');
  const [ziel, setZiel, clearZiel] = useDraft(`${quest.id}/spieltisch/neues-ziel`);
  const zielSubmit = useDraftSubmit();
  if (!d) return null;
  const q = d;
  const set = (fn: (x: Quest) => Quest) => change(fn);
  const zielAnlegen = async () => {
    const text = ziel.trim();
    if (!text) return;
    const db = store;
    await flush();
    await db.updateDoc(quest.id, (data) => ({ ...data, ziele: [...(data as unknown as Quest).ziele, { id: crypto.randomUUID(), text, erledigt: false }] }));
    clearZiel(ziel);
  };
  return (
    <li className={`quest-zeile ${q.status}`}>
      <div className="row" style={{ gap: 6 }}>
        <button type="button" className="kaempfer-name grow" aria-expanded={offen} onClick={() => setOffen(!offen)}>{q.titel}</button>
        <select value={q.status} aria-label={`Status ${q.titel}`} onChange={(e) => {
          const status = e.target.value as Quest['status'];
          set((x) => ({ ...x, status }));
          onLog(`${q.titel}: ${l[status]}`);
        }}>
          {QUEST_STATUS.map((st) => <option key={st} value={st}>{l[st]}</option>)}
        </select>
      </div>
      {offen && (
        <div className="quest-ziele">
          {q.ziele.map((z) => (
            <label key={z.id} className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
              <input type="checkbox" checked={z.erledigt} style={{ minHeight: 0 }} onChange={(e) => {
                const erledigt = e.target.checked;
                set((x) => ({ ...x, ziele: x.ziele.map((y) => (y.id === z.id ? { ...y, erledigt } : y)) }));
                if (erledigt) onLog(`${q.titel}: ✓ ${z.text}`);
              }} />
              <span className={z.erledigt ? 'muted' : undefined}>{z.text}</span>
            </label>
          ))}
          <form className="row" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); void zielSubmit.run(zielAnlegen); }}>
            <input aria-label={`${l.ziel} ${q.titel}`} placeholder={l.ziel} value={ziel} onChange={(e) => setZiel(e.target.value)} style={{ flex: '1 1 140px' }} />
            <button type="submit" disabled={!ziel.trim() || zielSubmit.busy}>{l.zielHinzu}</button>
          </form>
          {zielSubmit.error && <p className="error" role="alert">{zielSubmit.error}</p>}
        </div>
      )}
    </li>
  );
}
