import {
  Abenteuer,
  abenteuerRules,
  checkAll,
  DND_ABILITY_NAMES,
  DND_SG,
  DND_SKILLS,
  Kampagne,
  Nsc,
  Quest,
  Szene,
  t as tRule,
  type Beteiligter,
  type Begegnung,
  type dsa5,
  type LibraryEntry,
  type Probe,
  type SystemId,
} from '@wuerfelchronist/shared';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useApp } from '../lib/app-context';
import { flushAutosave } from '../lib/autosave';
import { newId, removeDoc, saveData, updateData, useAutosave, useDoc, useDocs, useLive, type Doc } from '../lib/docs';
import { useDraft, useDraftFields, useDraftSubmit } from '../lib/drafts';
import { SelectionError, SelectionPending, useViewSelection, useViewTab, ViewLoading } from '../lib/view-state';
import { store } from '../lib/store';
import { normaliseThemeId, THEMES } from '../lib/themes';
import { AbenteuerDruck } from './Druck';
import { abenteuerExportieren, abenteuerImportieren, dateiLesen, type ImportErgebnis } from '../lib/austausch';
import type { Austausch } from '@wuerfelchronist/shared';
import { CloseIcon, ConfirmButton, Field, fmt, LibraryPicker, Section, TextBlock, useT } from './ui';

const L = {
  de: {
    titel: 'Abenteuer', uebersicht: 'Kampagnen und Abenteuer', leer: 'Lege eine Kampagne an und sammle ihre Abenteuer an einem Ort.',
    uebersichtKicker: 'Deine Spielwelten', uebersichtHinweis: 'Wähle ein Abenteuer für die Vorbereitung oder den nächsten Spielabend.',
    keineKampagne: 'Hier beginnt deine erste Kampagne.', keinAbenteuer: 'Noch kein Abenteuer. Beginne mit „Neues Abenteuer“.',
    kampagneVerwalten: 'Kampagne verwalten', kampagneLoeschen: 'Kampagne löschen', kampagneLoeschenFrage: 'Kampagne und alle zugehörigen Abenteuer löschen?',
    neueKampagne: 'Neue Kampagne', name: 'Name', system: 'Regelsystem', anlegen: 'Anlegen', neuesAbenteuer: 'Neues Abenteuer',
    kampagneAnlegen: 'Kampagne anlegen', abenteuerAnlegen: 'Abenteuer anlegen',
    oeffnen: 'Öffnen', geoeffnet: 'Geöffnet', wechseln: 'Abenteuer wechseln', szenen: 'Szenen', nscs: 'NSCs', quests: 'Quests', pruefung: 'Prüfung',
    einstellungen: 'Einstellungen', szeneAnlegen: '+ Szene anlegen', keineSzene: 'Noch keine Szene. Lege die erste an.', neueSzene: 'Neue Szene',
    szeneTitel: 'Titel', ort: 'Ort', vorlesetext: 'Vorlesetext', wasPassiert: 'Was passiert', wennEsHaengt: 'Wenn es hängt', geheim: 'Geheim · nur SL',
    proben: 'Proben', beteiligte: 'Beteiligte', ausgaenge: 'Weiter zu', belohnung: 'Belohnung', ende: 'Letzte Szene (braucht keinen Ausgang)',
    gespeichert: 'Automatisch gespeichert', speichert: 'Speichert …', loeschen: 'Löschen', wirklich: 'Wirklich?', hoch: 'Nach oben', runter: 'Nach unten',
    nscWaehlen: 'NSC hinzufügen', gegnerWaehlen: 'Gegner aus der Bibliothek', ausgangWaehlen: 'Szene wählen …', keineAusgaenge: 'Noch kein Ausgang.',
    talent: 'Talent', anwendung: 'Anwendung', mod: 'Mod.', modFehlt: 'Modifikator fehlt', probeHinzu: 'Probe hinzufügen', sg: 'SG', sgFehlt: 'SG fehlt',
    fertigkeit: 'Fertigkeit', rettungswurf: 'Rettungswurf', attribut: 'Attribut', art: 'Art', hinzufuegen: 'Hinzufügen', entfernen: 'Entfernen',
    nscAnlegen: '+ NSC anlegen', neuerNsc: 'Neuer NSC', rolle: 'Rolle', beschreibung: 'Beschreibung', werte: 'Werte aus der Bibliothek', keineWerte: 'Keine Werte verknüpft.',
    questAnlegen: '+ Quest anlegen', neueQuest: 'Neue Quest', status: 'Status', ziele: 'Ziele', hinweise: 'Hinweise und Geheimnisse', heldenWissen: 'Helden wissen es',
    zielHinzu: '+ Ziel', hinweisHinzu: '+ Hinweis', offen: 'offen', aktiv: 'aktiv', erledigt: 'erledigt', gescheitert: 'gescheitert',
    pruefen: 'Prüfen', allesGut: 'Keine Hinweise. Das Abenteuer ist vollständig verknüpft.', hinweisAnzahl: '{n} Hinweise', entscheid: 'SL-Entscheid',
    begruendung: 'Begründung', entscheiden: 'Als SL entscheiden', entschieden: 'Per SL-Entscheid erledigt', aufheben: 'Aufheben',
    theme: 'Theme dieses Abenteuers', helden: 'Helden der Gruppe', keineHelden: 'Noch keine Helden importiert (Bereich Helden).', stufen: 'Stufen der Gruppe (z. B. 3, 3, 4, 5); nur nötig ohne zugeordnete D&D-Helden',
    abenteuerLoeschen: 'Abenteuer löschen', drucken: 'Drucken …', exportieren: 'Exportieren',
    beispiele: 'Beispielabenteuer', beispielDsa: 'DSA5: Der Spuk von Wolfsfurt', beispielDnd: 'D&D 2024: Die Mine von Eschental', beispielFehler: 'Das Beispiel ließ sich nicht laden (offline?).',
    importKurz: 'Abenteuer importieren', importHinweis: 'Lade eine Würfelchronist-Datei oder beginne mit einem Beispiel.', importVorschau: 'Import vorbereiten',
    dateiWirdGelesen: 'Datei wird gelesen …', importLaeuft: 'Abenteuer wird importiert …', importUndBeispiele: 'Import und Beispiele',
    importTitel: 'Abenteuer aus Datei importieren', importDatei: 'Datei wählen (.wuerfelchronist.json)', importZiel: 'In Kampagne', neueAusDatei: 'Neue Kampagne „{name}“ aus der Datei',
    importieren: 'Importieren', importFertig: '„{name}“ importiert: {n} Einträge angelegt.', importHelden: '{n} Held(en) waren schon vorhanden.',
    importBib: '{n} eigene Werteblöcke übernommen.', importOffline: 'Offline: {n} Werteblöcke erst lokal, beim nächsten Import mit Verbindung auf den Server.',
    importFehlerJson: 'Die Datei ist kein gültiges JSON.', importFehlerFormat: 'Das ist keine Würfelchronist-Datei (oder eine neuere Version).', importBackup: 'Das ist ein Komplett-Backup. Bitte unter Einstellungen → Datensicherung einspielen.',
    importSystem: 'Regelsystem der Datei: {system}', abbrechen: 'Abbrechen', kampagne: 'Kampagne', kapitel: 'Kapitel', keinKapitel: 'ohne Kapitel', ausgangHinzu: 'Ausgang hinzufügen',
  },
  en: {
    titel: 'Adventure', uebersicht: 'Campaigns and adventures', leer: 'Create a campaign to keep its adventures together.',
    uebersichtKicker: 'Your worlds', uebersichtHinweis: 'Choose an adventure to prepare or continue your next game session.',
    keineKampagne: 'Your first campaign begins here.', keinAbenteuer: 'No adventure yet. Start with “New adventure”.',
    kampagneVerwalten: 'Manage campaign', kampagneLoeschen: 'Delete campaign', kampagneLoeschenFrage: 'Delete this campaign and all its adventures?',
    neueKampagne: 'New campaign', name: 'Name', system: 'Rules system', anlegen: 'Create', neuesAbenteuer: 'New adventure',
    kampagneAnlegen: 'Create campaign', abenteuerAnlegen: 'Create adventure',
    oeffnen: 'Open', geoeffnet: 'Open now', wechseln: 'Switch adventure', szenen: 'Scenes', nscs: 'NPCs', quests: 'Quests', pruefung: 'Check',
    einstellungen: 'Settings', szeneAnlegen: '+ Add scene', keineSzene: 'No scene yet. Create the first one.', neueSzene: 'New scene',
    szeneTitel: 'Title', ort: 'Location', vorlesetext: 'Read-aloud text', wasPassiert: 'What happens', wennEsHaengt: 'If the players get stuck', geheim: 'Secret · GM only',
    proben: 'Checks', beteiligte: 'Involved', ausgaenge: 'Leads to', belohnung: 'Reward', ende: 'Final scene (needs no exit)',
    gespeichert: 'Saved automatically', speichert: 'Saving …', loeschen: 'Delete', wirklich: 'Really?', hoch: 'Move up', runter: 'Move down',
    nscWaehlen: 'Add NPC', gegnerWaehlen: 'Enemy from the library', ausgangWaehlen: 'Choose scene …', keineAusgaenge: 'No exit yet.',
    talent: 'Skill', anwendung: 'Application', mod: 'Mod.', modFehlt: 'Modifier missing', probeHinzu: 'Add check', sg: 'DC', sgFehlt: 'DC missing',
    fertigkeit: 'Skill', rettungswurf: 'Saving throw', attribut: 'Ability', art: 'Type', hinzufuegen: 'Add', entfernen: 'Remove',
    nscAnlegen: '+ Add NPC', neuerNsc: 'New NPC', rolle: 'Role', beschreibung: 'Description', werte: 'Stats from the library', keineWerte: 'No stats linked.',
    questAnlegen: '+ Add quest', neueQuest: 'New quest', status: 'Status', ziele: 'Objectives', hinweise: 'Clues and secrets', heldenWissen: 'Heroes know it',
    zielHinzu: '+ Objective', hinweisHinzu: '+ Clue', offen: 'open', aktiv: 'active', erledigt: 'done', gescheitert: 'failed',
    pruefen: 'Check', allesGut: 'No issues. The adventure is fully linked.', hinweisAnzahl: '{n} issues', entscheid: 'GM ruling',
    begruendung: 'Reason', entscheiden: 'Decide as GM', entschieden: 'Settled by GM ruling', aufheben: 'Undo',
    theme: 'Theme of this adventure', helden: 'Heroes of the group', keineHelden: 'No heroes imported yet (Heroes area).', stufen: 'Party levels (e.g. 3, 3, 4, 5); only needed without assigned D&D heroes',
    abenteuerLoeschen: 'Delete adventure', drucken: 'Print …', exportieren: 'Export',
    beispiele: 'Sample adventures', beispielDsa: 'DSA5: The Haunting of Wolfsfurt (German)', beispielDnd: 'D&D 2024: The Mine of Eschental (German)', beispielFehler: 'The sample could not be loaded (offline?).',
    importKurz: 'Import an adventure', importHinweis: 'Load a Würfelchronist file or begin with a sample.', importVorschau: 'Prepare import',
    dateiWirdGelesen: 'Reading file …', importLaeuft: 'Importing adventure …', importUndBeispiele: 'Import and samples',
    importTitel: 'Import adventure from file', importDatei: 'Choose file (.wuerfelchronist.json)', importZiel: 'Into campaign', neueAusDatei: 'New campaign “{name}” from the file',
    importieren: 'Import', importFertig: '“{name}” imported: {n} entries created.', importHelden: '{n} hero(es) already existed.',
    importBib: '{n} own stat blocks added.', importOffline: 'Offline: {n} stat blocks only local for now; import again when online to put them on the server.',
    importFehlerJson: 'The file is not valid JSON.', importFehlerFormat: 'This is not a Würfelchronist file (or a newer version).', importBackup: 'This is a full backup. Please restore it under Settings → Backup.',
    importSystem: 'Rules system of the file: {system}', abbrechen: 'Cancel', kampagne: 'Campaign', kapitel: 'Chapter', keinKapitel: 'no chapter', ausgangHinzu: 'Add exit',
  },
};
type Lx = (typeof L)['de'];

export function AbenteuerView() {
  const { abenteuerId, locale } = useApp();
  const abenteuer = useDoc<Abenteuer>(abenteuerId);
  if (!abenteuerId || abenteuer === null) return <Uebersicht />;
  if (abenteuer === undefined) return <ViewLoading title={locale === 'de' ? 'Abenteuer' : 'Adventure'} />;
  return <AbenteuerArbeit abenteuer={abenteuer} />;
}

// ------------------------------------------------------------------ Übersicht

export function Uebersicht() {
  const l = useT(L);
  const { setAbenteuerId, abenteuerId, t } = useApp();
  const kampagnen = useDocs<Kampagne>('kampagne');
  const alleAbenteuer = useDocs<Abenteuer>('abenteuer');
  const [name, setName, clearName] = useDraft('uebersicht/neue-kampagne/name');
  const [systemDraft, setSystem, clearSystem] = useDraft('uebersicht/neue-kampagne/system', 'dsa5');
  const system: SystemId = systemDraft === 'dnd2024' ? 'dnd2024' : 'dsa5';
  const [formularOffen, setFormularOffen] = useState(false);
  const [neueKampagneId, setNeueKampagneId] = useState<string | null>(null);
  const [speichert, setSpeichert] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const schreibt = useRef(false);
  const anlegenKnopf = useRef<HTMLButtonElement>(null);
  const nameFeld = useRef<HTMLInputElement>(null);
  const formularId = useId();

  useEffect(() => { if (formularOffen) nameFeld.current?.focus(); }, [formularOffen]);

  const schliessen = () => {
    if (schreibt.current) return;
    setFormularOffen(false);
    anlegenKnopf.current?.focus();
  };

  const kampagneAnlegen = async () => {
    if (!name.trim() || schreibt.current) return;
    schreibt.current = true;
    setSpeichert(true);
    setFehler(null);
    try {
      const id = newId('kampagne');
      await saveData('kampagne', id, null, system, Kampagne.parse({ name: name.trim(), system }));
      clearName(name);
      clearSystem(systemDraft);
      setFormularOffen(false);
      setNeueKampagneId(id);
    } catch (error) {
      setFehler(error instanceof Error ? error.message : String(error));
    } finally {
      schreibt.current = false;
      setSpeichert(false);
    }
  };

  return (
    <div className="overview">
      <header className="overview-header">
        <div>
          <p className="overview-kicker">{l.uebersichtKicker}</p>
          <h1>{l.uebersicht}</h1>
          <p className="overview-intro">{l.uebersichtHinweis}</p>
        </div>
        <div className="overview-header-actions">
          <button ref={anlegenKnopf} type="button" className="primary" aria-expanded={formularOffen} aria-controls={formularOffen ? formularId : undefined} disabled={speichert}
            onClick={() => { if (formularOffen) schliessen(); else { setFehler(null); setFormularOffen(true); } }}>{l.neueKampagne}</button>
          {abenteuerId && <button type="button" className="quiet-action" onClick={() => setAbenteuerId(null)}>{t('nav.schliessen')}</button>}
        </div>
      </header>
      <div className="overview-layout">
        <div className="campaign-register">
          {formularOffen && <form id={formularId} className="overview-form" aria-label={l.kampagneAnlegen} aria-busy={speichert}
            onSubmit={(e) => { e.preventDefault(); void kampagneAnlegen(); }}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); schliessen(); } }}>
            <label className="field">
              {l.neueKampagne}
              <input ref={nameFeld} value={name} disabled={speichert} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="field">
              {l.system}
              <select value={system} disabled={speichert} onChange={(e) => setSystem(e.target.value as SystemId)}>
                <option value="dsa5">DSA5</option>
                <option value="dnd2024">D&amp;D 2024</option>
              </select>
            </label>
            <div className="overview-form-actions">
              <button type="submit" className="primary" disabled={!name.trim() || speichert}>{l.anlegen}</button>
              <button type="button" className="quiet-action" disabled={speichert} onClick={schliessen}>{l.abbrechen}</button>
            </div>
            {fehler && <p className="overview-feedback error" role="alert">{fehler}</p>}
          </form>}
          {kampagnen.length === 0 && !formularOffen && <div className="overview-empty">
            <h2>{l.keineKampagne}</h2>
            <p>{l.leer}</p>
          </div>}
          {kampagnen.map((k) => (
            <KampagneKarte key={k.id} kampagne={k} abenteuer={alleAbenteuer.filter((a) => a.doc.parentId === k.id)} offen={abenteuerId} onOpen={setAbenteuerId} fokusAbenteuer={neueKampagneId === k.id} l={l} />
          ))}
        </div>
        <aside className="overview-aside" aria-label={l.importUndBeispiele}>
          <AbenteuerImport kampagnen={kampagnen} l={l} onOpen={setAbenteuerId} />
        </aside>
      </div>
    </div>
  );
}

function AbenteuerImport({ kampagnen, l, onOpen }: { kampagnen: Doc<Kampagne>[]; l: Lx; onOpen(id: string): void }) {
  const [datei, setDatei] = useState<Austausch | null>(null);
  const [ziel, setZiel] = useState('');
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);
  const [laeuft, setLaeuft] = useState<'lesen' | 'importieren' | null>(null);
  const beschaeftigt = useRef(false);
  const dateiFeld = useRef<HTMLInputElement>(null);
  const zielFeld = useRef<HTMLSelectElement>(null);
  const abenteuer = datei?.docs.find((d) => d.type === 'abenteuer');
  const kampagne = datei?.docs.find((d) => d.type === 'kampagne');
  const system = abenteuer?.system ?? null;
  const passend = kampagnen.filter((k) => k.data.system === system);

  useEffect(() => { if (datei) zielFeld.current?.focus(); }, [datei]);

  const vorbereiten = async (laden: () => Promise<File>, ladefehler = l.importFehlerFormat) => {
    if (beschaeftigt.current) return;
    beschaeftigt.current = true;
    setLaeuft('lesen');
    setMeldung(null);
    setDatei(null);
    try {
      let f: File;
      try { f = await laden(); } catch { throw new Error(ladefehler); }
      let a: Austausch;
      try { a = await dateiLesen(f); }
      catch (error) { throw new Error(error instanceof Error && error.message === 'json' ? l.importFehlerJson : l.importFehlerFormat); }
      if (a.art === 'backup') throw new Error(l.importBackup);
      setDatei(a);
      setZiel('');
    } catch (error) {
      setMeldung({ ok: false, text: error instanceof Error ? error.message : String(error) });
    } finally {
      beschaeftigt.current = false;
      setLaeuft(null);
    }
  };
  const beispiel = (name: string) => vorbereiten(async () => {
    const res = await fetch(`/beispiele/${name}`);
    if (!res.ok) throw new Error(String(res.status));
    return new File([await res.blob()], name, { type: 'application/json' });
  }, l.beispielFehler);
  const importieren = async () => {
    if (!datei || beschaeftigt.current) return;
    beschaeftigt.current = true;
    setLaeuft('importieren');
    setMeldung(null);
    try {
      const r: ImportErgebnis = await abenteuerImportieren(datei, ziel || null);
      const teile = [fmt(l.importFertig, { name: datei.titel, n: r.angelegt })];
      if (r.uebersprungen) teile.push(fmt(l.importHelden, { n: r.uebersprungen }));
      if (r.bibliothek) teile.push(fmt(l.importBib, { n: r.bibliothek }));
      if (r.bibliothekNurLokal) teile.push(fmt(l.importOffline, { n: r.bibliothekNurLokal }));
      setMeldung({ ok: true, text: teile.join(' ') });
      setDatei(null);
      // Der Import darf eine inzwischen verlassene Übersicht nicht erneut öffnen.
      if (r.abenteuerId && dateiFeld.current) onOpen(r.abenteuerId);
    } catch (error) {
      setMeldung({ ok: false, text: error instanceof Error ? error.message : String(error) });
    } finally {
      beschaeftigt.current = false;
      setLaeuft(null);
    }
  };

  return (
    <section className="overview-import" aria-label={l.importTitel} aria-busy={!!laeuft}>
      <h2>{l.importKurz}</h2>
      <p className="muted">{l.importHinweis}</p>
      <label className="field">
        {l.importDatei}
        <input ref={dateiFeld} type="file" accept=".json,application/json" disabled={!!laeuft}
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void vorbereiten(async () => f); }} />
      </label>
      {datei && abenteuer && (
        <section className="overview-import-preview" aria-label={l.importVorschau}>
          <h3>{datei.titel}</h3>
          <p className="muted">{fmt(l.importSystem, { system: system === 'dnd2024' ? 'D&D 2024' : 'DSA5' })}</p>
          <label className="field">
            {l.importZiel}
            <select ref={zielFeld} value={ziel} disabled={!!laeuft} onChange={(e) => setZiel(e.target.value)}>
              <option value="">{fmt(l.neueAusDatei, { name: String(kampagne?.data.name ?? datei.titel) })}</option>
              {passend.map((k) => <option key={k.id} value={k.id}>{k.data.name}</option>)}
            </select>
          </label>
          <div className="overview-form-actions">
            <button type="button" className="primary" disabled={!!laeuft} onClick={() => void importieren()}>{l.importieren}</button>
            <button type="button" className="quiet-action" disabled={!!laeuft} onClick={() => { setDatei(null); setMeldung(null); dateiFeld.current?.focus(); }}>{l.abbrechen}</button>
          </div>
        </section>
      )}
      {laeuft && <p className="overview-feedback muted" role="status">{laeuft === 'lesen' ? l.dateiWirdGelesen : l.importLaeuft}</p>}
      {meldung && <p className={`overview-feedback ${meldung.ok ? 'ok' : 'error'}`} role={meldung.ok ? 'status' : 'alert'}>{meldung.text}</p>}
      <div className="overview-samples">
        <h3>{l.beispiele}</h3>
        <ul className="overview-sample-list">
          <li><button type="button" className="quiet-action" disabled={!!laeuft} onClick={() => void beispiel('dsa5-der-spuk-von-wolfsfurt.wuerfelchronist.json')}>{l.beispielDsa}</button></li>
          <li><button type="button" className="quiet-action" disabled={!!laeuft} onClick={() => void beispiel('dnd-die-mine-von-eschental.wuerfelchronist.json')}>{l.beispielDnd}</button></li>
        </ul>
      </div>
    </section>
  );
}

function KampagneKarte({ kampagne, abenteuer, offen, onOpen, fokusAbenteuer, l }: {
  kampagne: Doc<Kampagne>;
  abenteuer: Doc<Abenteuer>[];
  offen: string | null;
  onOpen(id: string): void;
  fokusAbenteuer: boolean;
  l: Lx;
}) {
  const { go } = useApp();
  const [name, setName, clearName] = useDraft(`${kampagne.id}/neues-abenteuer/name`);
  const [formularOffen, setFormularOffen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const beschaeftigt = useRef(false);
  const anlegenKnopf = useRef<HTMLButtonElement>(null);
  const nameFeld = useRef<HTMLInputElement>(null);
  const formularId = useId();

  useEffect(() => { if (fokusAbenteuer) anlegenKnopf.current?.focus(); }, [fokusAbenteuer]);
  useEffect(() => { if (formularOffen) nameFeld.current?.focus(); }, [formularOffen]);

  const schliessen = () => {
    if (beschaeftigt.current) return;
    setFormularOffen(false);
    anlegenKnopf.current?.focus();
  };
  const ausfuehren = async (action: () => Promise<void>) => {
    if (beschaeftigt.current) return;
    beschaeftigt.current = true;
    setBusy(true);
    setFehler(null);
    try { await action(); }
    catch (error) { setFehler(error instanceof Error ? error.message : String(error)); }
    finally { beschaeftigt.current = false; setBusy(false); }
  };
  const anlegen = async () => {
    if (!name.trim()) return;
    await ausfuehren(async () => {
      const id = newId('abenteuer');
      const theme = kampagne.data.system === 'dsa5' ? 'aventurien' : 'duester';
      await saveData('abenteuer', id, kampagne.id, kampagne.data.system, Abenteuer.parse({ name: name.trim(), system: kampagne.data.system, themeId: theme }));
      clearName(name);
      setFormularOffen(false);
      onOpen(id);
    });
  };
  return (
    <section className="campaign-section" aria-label={kampagne.data.name} aria-busy={busy}>
      <header className="campaign-header">
        <div className="campaign-heading">
          <p className="campaign-system">{kampagne.data.system === 'dsa5' ? 'DSA5' : 'D&D 2024'}</p>
          <h2>{kampagne.data.name}</h2>
        </div>
        <div className="campaign-actions">
          <button ref={anlegenKnopf} type="button" className="quiet-action" aria-expanded={formularOffen} aria-controls={formularOffen ? formularId : undefined} disabled={busy}
            onClick={() => { if (formularOffen) schliessen(); else { setFehler(null); setFormularOffen(true); } }}>{l.neuesAbenteuer}</button>
          <details className="campaign-management">
            <summary>{l.kampagneVerwalten}</summary>
            <ConfirmButton label={l.kampagneLoeschen} confirm={l.kampagneLoeschenFrage} onConfirm={() => void ausfuehren(() => removeDoc(kampagne.id))} />
          </details>
        </div>
      </header>
      <ul className="adventure-index">
        {abenteuer.map((a) => (
          <li key={a.id} className="adventure-row" data-active={offen === a.id}>
            <strong className="adventure-name">{a.data.name}</strong>
            <div className="adventure-actions">
              <button type="button" className="quiet-action" disabled={busy} onClick={() => void ausfuehren(() => abenteuerExportieren(a.id))}>{l.exportieren}</button>
              {offen === a.id ? (
                <button type="button" disabled={busy} onClick={() => go('abenteuer')}>{l.geoeffnet}</button>
              ) : (
                <button type="button" disabled={busy} onClick={() => onOpen(a.id)}>{l.oeffnen}</button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {abenteuer.length === 0 && !formularOffen && <p className="overview-empty">{l.keinAbenteuer}</p>}
      {formularOffen && <form id={formularId} className="overview-form" aria-label={l.abenteuerAnlegen}
        onSubmit={(e) => { e.preventDefault(); void anlegen(); }}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); schliessen(); } }}>
        <label className="field">
          {l.neuesAbenteuer}
          <input ref={nameFeld} value={name} disabled={busy} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="overview-form-actions">
          <button type="submit" className="primary" disabled={!name.trim() || busy}>{l.anlegen}</button>
          <button type="button" className="quiet-action" disabled={busy} onClick={schliessen}>{l.abbrechen}</button>
        </div>
      </form>}
      {fehler && <p className="overview-feedback error" role="alert">{fehler}</p>}
    </section>
  );
}

// ------------------------------------------------------------------ Arbeitsbereich

type Tab = 'szenen' | 'nscs' | 'quests' | 'pruefung' | 'einstellungen';

function AbenteuerArbeit({ abenteuer }: { abenteuer: Doc<Abenteuer> }) {
  const l = useT(L);
  const { setAbenteuerId } = useApp();
  const [tab, setTab] = useViewTab<Tab>('szenen', ['szenen', 'nscs', 'quests', 'pruefung', 'einstellungen']);
  const [druck, setDruck] = useState(false);
  return (
    <>
      <header className="page-header">
        <h1 className="grow" style={{ margin: 0 }}>{abenteuer.data.name}</h1>
        <button type="button" onClick={() => setDruck(true)}>{l.drucken}</button>
        <button type="button" onClick={() => setAbenteuerId(null)}>{l.wechseln}</button>
      </header>
      {druck && <AbenteuerDruck abenteuer={abenteuer} onClose={() => setDruck(false)} />}
      <div role="tablist" className="row section-tabs" aria-label={l.titel}>
        {(['szenen', 'nscs', 'quests', 'pruefung', 'einstellungen'] as Tab[]).map((x) => (
          <button key={x} type="button" role="tab" className="chip" aria-selected={tab === x} onClick={() => setTab(x)}>{l[x]}</button>
        ))}
      </div>
      {tab === 'szenen' && <SzenenTab abenteuer={abenteuer} l={l} />}
      {tab === 'nscs' && <NscTab abenteuer={abenteuer} l={l} />}
      {tab === 'quests' && <QuestTab abenteuer={abenteuer} l={l} />}
      {tab === 'pruefung' && <PruefungTab abenteuer={abenteuer} l={l} />}
      {tab === 'einstellungen' && <EinstellungenTab abenteuer={abenteuer} l={l} />}
    </>
  );
}

export function useSzenen(abenteuerId: string | null): Doc<Szene>[] {
  const szenen = useDocs<Szene>('szene', abenteuerId);
  return useMemo(() => [...szenen].sort((a, b) => a.data.nr - b.data.nr || a.data.titel.localeCompare(b.data.titel)), [szenen]);
}

function Liste<T>({ items, selected, onSelect, label, render, onAdd, addLabel, busy = false, fehler = false }: {
  items: Doc<T>[];
  selected: string | null;
  onSelect(id: string): void;
  label: string;
  render(d: Doc<T>, i: number): string;
  onAdd(): void;
  addLabel: string;
  busy?: boolean;
  fehler?: boolean;
}) {
  return (
    <nav className="panel seiten-liste" aria-label={label}>
      <ul>
        {items.map((d, i) => (
          <li key={d.id}>
            <button type="button" disabled={busy} aria-current={d.id === selected ? 'true' : undefined} onClick={() => onSelect(d.id)}>{render(d, i)}</button>
          </li>
        ))}
      </ul>
      <button type="button" className="add" disabled={busy} onClick={onAdd}>{addLabel}</button>
      {fehler && <SelectionError />}
    </nav>
  );
}

async function szeneVerschieben(szenen: Doc<Szene>[], id: string, dir: -1 | 1): Promise<void> {
  const i = szenen.findIndex((s) => s.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= szenen.length) return;
  const a = szenen[i]!;
  const b = szenen[j]!;
  await updateData<Szene>(a.id, (d) => ({ ...d, nr: b.data.nr }));
  await updateData<Szene>(b.id, (d) => ({ ...d, nr: a.data.nr === b.data.nr ? a.data.nr + dir : a.data.nr }));
}

/** Vollständiger Szenen-Editor zum Einbetten, z. B. am Spieltisch während des Spiels. */
export function SzeneBearbeiten({ szene, abenteuer }: { szene: Doc<Szene>; abenteuer: Doc<Abenteuer> }) {
  const l = useT(L);
  const szenen = useSzenen(abenteuer.id);
  return <SzeneEditor key={szene.id} szene={szene} abenteuer={abenteuer} szenen={szenen} l={l} onMove={(d) => void szeneVerschieben(szenen, szene.id, d)} />;
}

/** Probe auswählen, ohne sie zu speichern (freie Probe am Spieltisch). */
export function ProbeWaehlen({ system, onProbe }: { system: SystemId; onProbe(p: Probe): void }) {
  const l = useT(L);
  return <ProbenEditor system={system} proben={[]} onChange={(p) => p[0] && onProbe(p[0])} l={l} />;
}

function SzenenTab({ abenteuer, l }: { abenteuer: Doc<Abenteuer>; l: Lx }) {
  const szenen = useSzenen(abenteuer.id);
  const { aktuell, warten, waehle: setSel, neu, busy, fehler } = useViewSelection(szenen);
  const anlegen = async () => {
    const id = newId('szene');
    const nr = (szenen.at(-1)?.data.nr ?? 0) + 1;
    const vorher = szenen.at(-1);
    const db = store;
    await neu(id, async () => {
      if (vorher) await flushAutosave(db, vorher.id);
      await db.transaction('rw', db.docs, async () => {
        await db.saveDoc({type:'szene', id, parentId:abenteuer.id, system:abenteuer.data.system, deleted:false, data:Szene.parse({titel:l.neueSzene,nr})});
        // Creation and the automatic exit either both commit or both roll back.
        if (vorher) await db.updateDoc(vorher.id, (data) => {
          const d = data as unknown as Szene;
          return d.ausgaenge.length === 0 && !d.ende ? {...data,ausgaenge:[id]} : data;
        });
      });
    });
  };
  const verschieben = (id: string, dir: -1 | 1) => szeneVerschieben(szenen, id, dir);
  return (
    <div className="arbeit">
      <Liste items={szenen} selected={aktuell?.id ?? null} onSelect={setSel} label={l.szenen} render={(s, i) => `${i + 1} · ${s.data.titel}`} onAdd={() => void anlegen()} addLabel={l.szeneAnlegen} busy={busy} fehler={fehler} />
      {warten ? (
        <SelectionPending busy={busy} />
      ) : aktuell ? (
        <SzeneEditor key={aktuell.id} szene={aktuell} abenteuer={abenteuer} szenen={szenen} l={l} onMove={(d) => void verschieben(aktuell.id, d)} />
      ) : (
        <p className="panel muted grow">{l.keineSzene}</p>
      )}
    </div>
  );
}

function SzeneEditor({ szene, abenteuer, szenen, l, onMove }: {
  szene: Doc<Szene>;
  abenteuer: Doc<Abenteuer>;
  szenen: Doc<Szene>[];
  l: Lx;
  onMove(dir: -1 | 1): void;
}) {
  const [d, change, dirty] = useAutosave(szene);
  const nscs = useDocs<Nsc>('nsc', abenteuer.id);
  if (!d) return null;
  const set = <K extends keyof Szene>(k: K, v: Szene[K]) => change((x) => ({ ...x, [k]: v }));
  const nr = szenen.findIndex((s) => s.id === szene.id) + 1;
  const kapitel = abenteuer.data.kapitel;
  const andere = szenen.filter((s) => s.id !== szene.id && !d.ausgaenge.includes(s.id));
  const beteiligtHinzu = (b: Beteiligter) => {
    if (d.beteiligte.some((x) => x.ref === b.ref)) return;
    set('beteiligte', [...d.beteiligte, b]);
  };

  return (
    <div className="editor">
      <article className="panel editor-main">
        <div className="row">
          <span className="label grow">Szene {nr}{d.ort ? ` · ${l.ort}: ${d.ort}` : ''}</span>
          <span className="muted" aria-live="polite" style={{ fontSize: 13 }}>{dirty ? l.speichert : l.gespeichert}</span>
        </div>
        <div className="row">
          <Field label={l.szeneTitel} value={d.titel} onChange={(v) => set('titel', v)} width="min(100%, 420px)" />
          <Field label={l.ort} value={d.ort} onChange={(v) => set('ort', v)} width={240} />
          {kapitel.length > 0 && (
            <label className="field">
              {l.kapitel}
              <select value={d.kapitelId ?? ''} onChange={(e) => set('kapitelId', e.target.value || null)}>
                <option value="">{l.keinKapitel}</option>
                {kapitel.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
              </select>
            </label>
          )}
        </div>
        <TextBlock label={l.vorlesetext} tone="vorlesen" value={d.vorlesetext} onChange={(v) => set('vorlesetext', v)} />
        <TextBlock label={l.wasPassiert} value={d.wasPassiert} onChange={(v) => set('wasPassiert', v)} placeholder="@NSC-Name verlinkt einen NSC" />
        <ProbenEditor system={abenteuer.data.system} proben={d.proben} onChange={(p) => set('proben', p)} l={l} />
        <TextBlock label={l.wennEsHaengt} value={d.wennEsHaengt} onChange={(v) => set('wennEsHaengt', v)} />
        <TextBlock label={l.geheim} tone="geheim" value={d.geheim} onChange={(v) => set('geheim', v)} />
        <div className="row">
          <button type="button" onClick={() => onMove(-1)} disabled={nr <= 1}>{l.hoch}</button>
          <button type="button" onClick={() => onMove(1)} disabled={nr >= szenen.length}>{l.runter}</button>
          <span className="grow" />
          <ConfirmButton label={l.loeschen} confirm={l.wirklich} onConfirm={() => void removeDoc(szene.id)} />
        </div>
      </article>

      <aside className="editor-side">
        <section className="panel">
          <Section title={l.beteiligte}>
            <ul className="tag-liste">
              {d.beteiligte.map((b) => (
                <li key={b.ref}>
                  <span>{b.name}</span>
                  <button type="button" aria-label={`${b.name} ${l.entfernen}`} onClick={() => set('beteiligte', d.beteiligte.filter((x) => x.ref !== b.ref))}><CloseIcon /></button>
                </li>
              ))}
            </ul>
            {nscs.length > 0 && (
              <label className="field">
                {l.nscWaehlen}
                <select value="" onChange={(e) => {
                  const n = nscs.find((x) => x.id === e.target.value);
                  if (n) beteiligtHinzu({ art: 'nsc', ref: n.id, name: n.data.name, notiz: '' });
                }}>
                  <option value="">…</option>
                  {nscs.filter((n) => !d.beteiligte.some((b) => b.ref === n.id)).map((n) => <option key={n.id} value={n.id}>{n.data.name}</option>)}
                </select>
              </label>
            )}
            <LibraryPicker system={abenteuer.data.system} kinds={['kreatur', 'nsc']} label={l.gegnerWaehlen} onPick={(e) => beteiligtHinzu({ art: 'bibliothek', ref: e.id, name: e.name, notiz: '' })} />
          </Section>
        </section>
        <section className="panel">
          <Section title={l.ausgaenge}>
            {d.ausgaenge.length === 0 && <p className="muted" style={{ margin: 0 }}>{l.keineAusgaenge}</p>}
            <ul className="tag-liste">
              {d.ausgaenge.map((a) => {
                const z = szenen.find((s) => s.id === a);
                return (
                  <li key={a}>
                    <span>{z ? `${szenen.indexOf(z) + 1} · ${z.data.titel}` : '?'}</span>
                    <button type="button" aria-label={l.entfernen} onClick={() => set('ausgaenge', d.ausgaenge.filter((x) => x !== a))}><CloseIcon /></button>
                  </li>
                );
              })}
            </ul>
            {andere.length > 0 && (
              <label className="field">
                {l.ausgangHinzu}
                <select value="" onChange={(e) => e.target.value && set('ausgaenge', [...d.ausgaenge, e.target.value])}>
                  <option value="">{l.ausgangWaehlen}</option>
                  {andere.map((s) => <option key={s.id} value={s.id}>{szenen.indexOf(s) + 1} · {s.data.titel}</option>)}
                </select>
              </label>
            )}
            <label className="row" style={{ gap: 8, flexWrap: 'nowrap', marginTop: 8 }}>
              <input type="checkbox" checked={d.ende} onChange={(e) => set('ende', e.target.checked)} style={{ minHeight: 0 }} />
              {l.ende}
            </label>
          </Section>
        </section>
        <section className="panel">
          <TextBlock label={l.belohnung} value={d.belohnung} onChange={(v) => set('belohnung', v)} rows={2} />
        </section>
      </aside>
    </div>
  );
}

// ------------------------------------------------------------------ Proben

function ProbenEditor({ system, proben, onChange, l }: { system: SystemId; proben: Probe[]; onChange(p: Probe[]): void; l: Lx }) {
  const { locale } = useApp();
  const [kandidat, setKandidat] = useState<LibraryEntry | null>(null);
  const [anwendung, setAnwendung] = useState('');
  const [mod, setMod] = useState('');
  const [dndArt, setDndArt] = useState<'fertigkeit' | 'rettungswurf' | 'attribut'>('fertigkeit');
  const [dndKey, setDndKey] = useState(DND_SKILLS[0]!.key);
  const [sg, setSg] = useState('');

  const zahl = (s: string): number | null => (s.trim() === '' || Number.isNaN(Number(s)) ? null : Math.trunc(Number(s)));
  const update = (id: string, change: Partial<Probe>) => onChange(proben.map((p) => (p.id === id ? ({ ...p, ...change } as Probe) : p)));

  const hinzu = () => {
    if (system === 'dsa5') {
      if (!kandidat) return;
      const werte = (kandidat.data as { werte?: { probe?: string[] } }).werte;
      onChange([
        ...proben,
        {
          id: crypto.randomUUID(), system: 'dsa5', talentId: kandidat.id, name: kandidat.name,
          probe: (werte?.probe ?? ['?', '?', '?']).slice(0, 3), anwendung: anwendung || undefined, mod: zahl(mod), url: kandidat.source?.url,
        },
      ]);
      setKandidat(null);
      setAnwendung('');
      setMod('');
    } else {
      const skill = DND_SKILLS.find((s) => s.key === dndKey);
      const ability = dndArt === 'fertigkeit' ? skill!.ability : dndKey;
      const name = dndArt === 'fertigkeit' ? skill![locale] : `${DND_ABILITY_NAMES[dndKey]![locale]}${dndArt === 'rettungswurf' ? (locale === 'de' ? '-Rettungswurf' : ' saving throw') : ''}`;
      onChange([...proben, { id: crypto.randomUUID(), system: 'dnd2024', art: dndArt, key: dndKey, name, attribut: ability, sg: zahl(sg), url: 'https://www.dndbeyond.com/srd' }]);
      setSg('');
    }
  };

  const anwendungen = (kandidat?.data as { text?: { de?: { applications?: { id: number; name: string }[] } } } | undefined)?.text?.de?.applications ?? [];

  return (
    <div className="field block">
      <span className="label">{l.proben}</span>
      <ul className="proben-liste">
        {proben.map((p) => (
          <li key={p.id} className={(p.system === 'dsa5' ? p.mod : p.sg) === null ? 'fehlt' : undefined}>
            <span className="grow">
              <strong>{p.name}</strong>
              {p.system === 'dsa5' ? ` · ${p.probe.join('/')}${p.anwendung ? ` · ${p.anwendung}` : ''}` : ` · ${DND_ABILITY_NAMES[p.attribut]?.kurz ?? p.attribut}`}
              {p.url && <> · <a href={p.url} target="_blank" rel="noreferrer">Regel</a></>}
            </span>
            {p.system === 'dsa5' ? (
              <label className="inline-field">
                {l.mod}
                <input type="number" value={p.mod ?? ''} placeholder="?" onChange={(e) => update(p.id, { mod: zahl(e.target.value) })} aria-label={`${p.name} ${l.mod}`} />
              </label>
            ) : (
              <label className="inline-field">
                {l.sg}
                <input type="number" value={p.sg ?? ''} placeholder="?" onChange={(e) => update(p.id, { sg: zahl(e.target.value) })} aria-label={`${p.name} ${l.sg}`} />
              </label>
            )}
            <button type="button" aria-label={`${p.name} ${l.entfernen}`} onClick={() => onChange(proben.filter((x) => x.id !== p.id))}><CloseIcon /></button>
          </li>
        ))}
      </ul>
      <div className="row probe-neu">
        {system === 'dsa5' ? (
          <>
            {kandidat ? (
              <span className="chip" aria-pressed="true">{kandidat.name} · {((kandidat.data as { werte?: { probe?: string[] } }).werte?.probe ?? []).join('/')}</span>
            ) : (
              <div style={{ flex: '1 1 240px' }}>
                <LibraryPicker system="dsa5" kinds={['talent']} label={l.talent} onPick={setKandidat} />
              </div>
            )}
            {kandidat && anwendungen.length > 0 && (
              <label className="field">
                {l.anwendung}
                <select value={anwendung} onChange={(e) => setAnwendung(e.target.value)}>
                  <option value="">–</option>
                  {anwendungen.map((a) => <option key={a.id} value={a.name}>{a.name}</option>)}
                </select>
              </label>
            )}
            {kandidat && <Field label={l.mod} type="number" value={mod} onChange={setMod} width={90} />}
            {kandidat && <button type="button" className="primary" style={{ alignSelf: 'flex-end' }} onClick={hinzu}>{l.probeHinzu}</button>}
            {kandidat && <button type="button" aria-label={l.abbrechen} style={{ alignSelf: 'flex-end' }} onClick={() => setKandidat(null)}><CloseIcon /></button>}
          </>
        ) : (
          <>
            <label className="field">
              {l.art}
              <select value={dndArt} onChange={(e) => { const a = e.target.value as typeof dndArt; setDndArt(a); setDndKey(a === 'fertigkeit' ? DND_SKILLS[0]!.key : 'str'); }}>
                <option value="fertigkeit">{l.fertigkeit}</option>
                <option value="rettungswurf">{l.rettungswurf}</option>
                <option value="attribut">{l.attribut}</option>
              </select>
            </label>
            <label className="field">
              {dndArt === 'fertigkeit' ? l.fertigkeit : l.attribut}
              <select value={dndKey} onChange={(e) => setDndKey(e.target.value)}>
                {dndArt === 'fertigkeit'
                  ? DND_SKILLS.map((s) => <option key={s.key} value={s.key}>{s[locale]} ({DND_ABILITY_NAMES[s.ability]!.kurz})</option>)
                  : Object.entries(DND_ABILITY_NAMES).map(([k, v]) => <option key={k} value={k}>{v[locale]}</option>)}
              </select>
            </label>
            <label className="field">
              {l.sg}
              <input type="number" list="dnd-sg" value={sg} onChange={(e) => setSg(e.target.value)} style={{ width: 90 }} />
              <datalist id="dnd-sg">{DND_SG.map((x) => <option key={x.sg} value={x.sg}>{x[locale]}</option>)}</datalist>
            </label>
            <button type="button" className="primary" style={{ alignSelf: 'flex-end' }} onClick={hinzu}>{l.probeHinzu}</button>
          </>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ NSCs

function NscTab({ abenteuer, l }: { abenteuer: Doc<Abenteuer>; l: Lx }) {
  const nscs = useDocs<Nsc>('nsc', abenteuer.id);
  const sorted = useMemo(() => [...nscs].sort((a, b) => a.data.name.localeCompare(b.data.name)), [nscs]);
  const { aktuell, warten, waehle: setSel, neu, busy, fehler } = useViewSelection(sorted);
  const anlegen = async () => {
    const id = newId('nsc');
    await neu(id, () => saveData('nsc', id, abenteuer.id, abenteuer.data.system, Nsc.parse({ name: l.neuerNsc })));
  };
  return (
    <div className="arbeit">
      <Liste items={sorted} selected={aktuell?.id ?? null} onSelect={setSel} label={l.nscs} render={(n) => n.data.name} onAdd={() => void anlegen()} addLabel={l.nscAnlegen} busy={busy} fehler={fehler} />
      {warten ? <SelectionPending busy={busy} /> : aktuell && <NscEditor key={aktuell.id} nsc={aktuell} system={abenteuer.data.system} l={l} />}
    </div>
  );
}

function NscEditor({ nsc, system, l }: { nsc: Doc<Nsc>; system: SystemId; l: Lx }) {
  const [d, change, dirty] = useAutosave(nsc);
  const werte = useLive(async () => (d?.libraryId ? ((await store.library.get(d.libraryId))?.entry ?? null) : null), [d?.libraryId], null as LibraryEntry | null);
  if (!d) return null;
  const set = <K extends keyof Nsc>(k: K, v: Nsc[K]) => change((x) => ({ ...x, [k]: v }));
  return (
    <article className="panel editor-main" style={{ flex: '1 1 560px' }}>
      <div className="row">
        <Field label={l.name} value={d.name} onChange={(v) => set('name', v)} width={320} />
        <Field label={l.rolle} value={d.rolle} onChange={(v) => set('rolle', v)} width={280} />
        <span className="muted grow" style={{ textAlign: 'right', fontSize: 13 }}>{dirty ? l.speichert : l.gespeichert}</span>
      </div>
      <TextBlock label={l.beschreibung} value={d.beschreibung} onChange={(v) => set('beschreibung', v)} />
      <TextBlock label={l.geheim} tone="geheim" value={d.geheim} onChange={(v) => set('geheim', v)} />
      <Section title={l.werte}>
        {werte ? (
          <p className="row" style={{ margin: 0 }}>
            <strong className="grow">{werte.name}</strong>
            <button type="button" onClick={() => set('libraryId', null)}>{l.entfernen}</button>
          </p>
        ) : (
          <>
            <p className="muted" style={{ marginTop: 0 }}>{l.keineWerte}</p>
            <LibraryPicker system={system} kinds={['kreatur', 'nsc']} label={l.werte} onPick={(e) => set('libraryId', e.id)} />
          </>
        )}
      </Section>
      <div className="row"><span className="grow" /><ConfirmButton label={l.loeschen} confirm={l.wirklich} onConfirm={() => void removeDoc(nsc.id)} /></div>
    </article>
  );
}

// ------------------------------------------------------------------ Quests

function QuestTab({ abenteuer, l }: { abenteuer: Doc<Abenteuer>; l: Lx }) {
  const quests = useDocs<Quest>('quest', abenteuer.id);
  const { aktuell, warten, waehle: setSel, neu, busy, fehler } = useViewSelection(quests);
  const anlegen = async () => {
    const id = newId('quest');
    await neu(id, () => saveData('quest', id, abenteuer.id, abenteuer.data.system, Quest.parse({ titel: l.neueQuest })));
  };
  return (
    <div className="arbeit">
      <Liste items={quests} selected={aktuell?.id ?? null} onSelect={setSel} label={l.quests} render={(q) => `${q.data.titel} (${l[q.data.status]})`} onAdd={() => void anlegen()} addLabel={l.questAnlegen} busy={busy} fehler={fehler} />
      {warten ? <SelectionPending busy={busy} /> : aktuell && <QuestEditor key={aktuell.id} quest={aktuell} l={l} />}
    </div>
  );
}

function QuestEditor({ quest, l }: { quest: Doc<Quest>; l: Lx }) {
  const [d, change, dirty] = useAutosave(quest);
  if (!d) return null;
  const set = <K extends keyof Quest>(k: K, v: Quest[K]) => change((x) => ({ ...x, [k]: v }));
  return (
    <article className="panel editor-main" style={{ flex: '1 1 560px' }}>
      <div className="row">
        <Field label={l.szeneTitel} value={d.titel} onChange={(v) => set('titel', v)} width={360} />
        <label className="field">
          {l.status}
          <select value={d.status} onChange={(e) => set('status', e.target.value as Quest['status'])}>
            {(['offen', 'aktiv', 'erledigt', 'gescheitert'] as const).map((s) => <option key={s} value={s}>{l[s]}</option>)}
          </select>
        </label>
        <span className="muted grow" style={{ textAlign: 'right', fontSize: 13 }}>{dirty ? l.speichert : l.gespeichert}</span>
      </div>
      <Section title={l.ziele} actions={<button type="button" onClick={() => set('ziele', [...d.ziele, { id: crypto.randomUUID(), text: '', erledigt: false }])}>{l.zielHinzu}</button>}>
        <ul className="check-liste">
          {d.ziele.map((z, i) => (
            <li key={z.id}>
              <input type="checkbox" checked={z.erledigt} aria-label={`${l.erledigt}: ${z.text}`} onChange={(e) => set('ziele', d.ziele.map((x) => (x.id === z.id ? { ...x, erledigt: e.target.checked } : x)))} />
              <input className="grow" value={z.text} aria-label={`${l.ziele} ${i + 1}`} onChange={(e) => set('ziele', d.ziele.map((x) => (x.id === z.id ? { ...x, text: e.target.value } : x)))} />
              <button type="button" aria-label={l.entfernen} onClick={() => set('ziele', d.ziele.filter((x) => x.id !== z.id))}><CloseIcon /></button>
            </li>
          ))}
        </ul>
      </Section>
      <Section title={l.hinweise} actions={<button type="button" onClick={() => set('hinweise', [...d.hinweise, { id: crypto.randomUUID(), text: '', bekannt: false }])}>{l.hinweisHinzu}</button>}>
        <ul className="check-liste">
          {d.hinweise.map((h, i) => (
            <li key={h.id}>
              <input className="grow" value={h.text} aria-label={`${l.hinweise} ${i + 1}`} onChange={(e) => set('hinweise', d.hinweise.map((x) => (x.id === h.id ? { ...x, text: e.target.value } : x)))} />
              <label className="row" style={{ gap: 6, fontSize: 13 }}>
                <input type="checkbox" checked={h.bekannt} onChange={(e) => set('hinweise', d.hinweise.map((x) => (x.id === h.id ? { ...x, bekannt: e.target.checked } : x)))} />
                {l.heldenWissen}
              </label>
              <button type="button" aria-label={l.entfernen} onClick={() => set('hinweise', d.hinweise.filter((x) => x.id !== h.id))}><CloseIcon /></button>
            </li>
          ))}
        </ul>
      </Section>
      <TextBlock label={l.belohnung} value={d.belohnung} onChange={(v) => set('belohnung', v)} rows={2} />
      <div className="row"><span className="grow" /><ConfirmButton label={l.loeschen} confirm={l.wirklich} onConfirm={() => void removeDoc(quest.id)} /></div>
    </article>
  );
}

// ------------------------------------------------------------------ Prüfung

function PruefungTab({ abenteuer, l }: { abenteuer: Doc<Abenteuer>; l: Lx }) {
  const { locale, user } = useApp();
  const szenen = useDocs<Szene>('szene', abenteuer.id);
  const nscs = useDocs<Nsc>('nsc', abenteuer.id);
  const quests = useDocs<Quest>('quest', abenteuer.id);
  const begegnungen = useDocs<Begegnung>('begegnung', abenteuer.id);
  const refs = useMemo(() => {
    const s = new Set<string>();
    szenen.forEach((x) => x.data.beteiligte.forEach((b) => b.art === 'bibliothek' && s.add(b.ref)));
    begegnungen.forEach((b) => b.data.gegner.forEach((g) => s.add(g.libraryId)));
    return [...s];
  }, [szenen, begegnungen]);
  const bibliothek = useLive(
    async () => {
      const m = new Map<string, { name: string; hatQuelle: boolean }>();
      for (const e of await store.library.bulkGet(refs)) if (e) m.set(e.id, { name: e.name, hatQuelle: !!e.entry.source?.title });
      return m;
    },
    [refs.join(',')],
    new Map<string, { name: string; hatQuelle: boolean }>(),
  );
  const [grund, setGrund] = useDraftFields<Record<string, string>>(`${abenteuer.id}/pruefung/begruendungen`, {});
  const entscheidSubmit = useDraftSubmit();

  const ergebnis = checkAll(
    { abenteuer: abenteuer.data, szenen, nscs, quests, begegnungen },
    abenteuer.id,
    abenteuerRules,
    { data: { bibliothek } },
    abenteuer.data.entscheide,
  );
  const key = (i: { ruleId: string; path?: string }) => `${i.ruleId}|${i.path ?? ''}`;
  const entscheiden = async (i: { ruleId: string; path?: string }) => {
    const reason = (grund[key(i)] ?? '').trim();
    if (!reason) return;
    await updateData<Abenteuer>(abenteuer.id, (a) => ({
      ...a,
      entscheide: [...a.entscheide, { ruleId: i.ruleId, targetId: abenteuer.id, path: i.path, reason, author: user.displayName, decidedAt: new Date().toISOString() }],
    }));
    setGrund((old) => {
      if (old[key(i)] !== grund[key(i)]) return old;
      const next = { ...old };
      delete next[key(i)];
      return next;
    });
  };
  const aufheben = (i: { ruleId: string; path?: string }) =>
    void updateData<Abenteuer>(abenteuer.id, (a) => ({ ...a, entscheide: a.entscheide.filter((e) => !(e.ruleId === i.ruleId && e.path === i.path)) }));

  return (
    <section className="panel" aria-label={l.pruefung} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {ergebnis.open.length === 0 ? <p className="ok" style={{ margin: 0 }}>{l.allesGut}</p> : <strong>{fmt(l.hinweisAnzahl, { n: ergebnis.open.length })}</strong>}
      <ul className="pruef-liste">
        {ergebnis.issues.map((i) => (
          <li key={key(i)} className={i.ruling ? 'ruled-item' : i.severity}>
            <span className="grow">{tRule(locale, i.messageKey, i.params)}</span>
            {i.ruling ? (
              <span className="row" style={{ gap: 8 }}>
                <span className="muted">{l.entschieden}: {i.ruling.reason}</span>
                <button type="button" onClick={() => aufheben(i)}>{l.aufheben}</button>
              </span>
            ) : (
              <span className="row" style={{ gap: 8 }}>
                <input placeholder={l.begruendung} aria-label={`${l.begruendung}: ${tRule(locale, i.messageKey, i.params)}`} value={grund[key(i)] ?? ''} onChange={(e) => setGrund({ ...grund, [key(i)]: e.target.value })} />
                <button type="button" disabled={!(grund[key(i)] ?? '').trim() || entscheidSubmit.busy} onClick={() => void entscheidSubmit.run(() => entscheiden(i))}>{l.entscheiden}</button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {entscheidSubmit.error && <p className="error" role="alert">{entscheidSubmit.error}</p>}
    </section>
  );
}

// ------------------------------------------------------------------ Einstellungen

function EinstellungenTab({ abenteuer, l }: { abenteuer: Doc<Abenteuer>; l: Lx }) {
  const { locale, allowAdventureTheme } = useApp();
  const [d, change, dirty, flush] = useAutosave(abenteuer, 400);
  const helden = useDocs<{ held: dsa5.Dsa5Held }>('held');
  const [stufenText, setStufenText] = useState(() => abenteuer.data.gruppenstufen.join(', '));
  const [kapitelName, setKapitelName, clearKapitelName] = useDraft(`${abenteuer.id}/kapitel/name`);
  const kapitelSubmit = useDraftSubmit();
  if (!d) return null;
  const set = <K extends keyof Abenteuer>(k: K, v: Abenteuer[K]) => change((x) => ({ ...x, [k]: v }));
  const passende = helden.filter((h) => h.doc.system === d.system);
  const kapitelAnlegen = async () => {
    const name = kapitelName.trim();
    if (!name) return;
    const db = store;
    await flush();
    await db.updateDoc(abenteuer.id, (data) => ({ ...data, kapitel: [...(data as unknown as Abenteuer).kapitel, { id: crypto.randomUUID(), name }] }));
    clearKapitelName(kapitelName);
  };
  return (
    <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="row">
        <Field label={l.name} value={d.name} onChange={(v) => v.trim() && set('name', v)} width={360} />
        <span className="muted grow" style={{ textAlign: 'right', fontSize: 13 }}>{dirty ? l.speichert : l.gespeichert}</span>
      </div>
      <TextBlock label={l.beschreibung} value={d.beschreibung} onChange={(v) => set('beschreibung', v)} rows={2} />
      <fieldset className="theme-wahl">
        <legend className="label">{l.theme}</legend>
        <div className="row">
          {THEMES.map((th) => (
            <label key={th.id} className="theme-mini" style={{ background: th.bg, color: th.ink, borderColor: th.line }}>
              <input type="radio" name="abenteuer-theme" checked={normaliseThemeId(d.themeId) === th.id} onChange={() => set('themeId', th.id)} />
              <span style={{ background: th.accent }} aria-hidden="true" />
              {th.name}
            </label>
          ))}
        </div>
        <p className="muted">{locale === 'de'
          ? allowAdventureTheme ? 'Abenteuer-Themes sind für dein Konto aktiviert. Diese Auswahl gilt, solange dieses Abenteuer geöffnet ist.' : 'Dein persönliches Theme bleibt aktiv. Abenteuer-Themes kannst du ausdrücklich in deinen persönlichen Einstellungen einschalten.'
          : allowAdventureTheme ? 'Adventure themes are enabled for your account. This choice applies while this adventure is open.' : 'Your personal theme stays active. Enable adventure themes explicitly in your personal settings.'}</p>
      </fieldset>
      <Section title={l.kapitel}>
        <ul className="tag-liste">
          {d.kapitel.map((k) => (
            <li key={k.id}>
              <span>{k.name}</span>
              <button type="button" aria-label={l.entfernen} onClick={() => set('kapitel', d.kapitel.filter((x) => x.id !== k.id))}><CloseIcon /></button>
            </li>
          ))}
        </ul>
        <form className="row" onSubmit={(e) => { e.preventDefault(); void kapitelSubmit.run(kapitelAnlegen); }}>
          <input aria-label={l.kapitel} value={kapitelName} onChange={(e) => setKapitelName(e.target.value)} placeholder={l.kapitel} />
          <button type="submit" disabled={!kapitelName.trim() || kapitelSubmit.busy}>{l.hinzufuegen}</button>
        </form>
        {kapitelSubmit.error && <p className="error" role="alert">{kapitelSubmit.error}</p>}
      </Section>
      <Section title={l.helden}>
        {passende.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>{l.keineHelden}</p>
        ) : (
          <div className="row">
            {passende.map((h) => (
              <label key={h.id} className="row" style={{ gap: 6 }}>
                <input type="checkbox" checked={d.heldIds.includes(h.id)} onChange={(e) => set('heldIds', e.target.checked ? [...d.heldIds, h.id] : d.heldIds.filter((x) => x !== h.id))} />
                {h.data.held.name}
              </label>
            ))}
          </div>
        )}
        {d.system === 'dnd2024' && (
          <Field
            label={l.stufen}
            value={stufenText}
            onChange={(v) => {
              setStufenText(v);
              const stufen = v.split(/[,\s]+/).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 20);
              set('gruppenstufen', stufen);
            }}
            width={320}
          />
        )}
      </Section>
      <div className="row"><span className="grow" /><ConfirmButton label={l.abenteuerLoeschen} confirm={l.wirklich} onConfirm={() => void removeDoc(abenteuer.id)} /></div>
    </section>
  );
}
