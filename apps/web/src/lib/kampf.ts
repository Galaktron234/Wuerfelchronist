import { dnd2024, dsa5, heldenZustaendeSichern, kaempferMitZustand, kampfAendern, schadenAnwenden, Kampf, Sitzung, type Abenteuer, type Begegnung, type Ereignis, type Kaempfer, type LibraryEntry, type SystemId } from '@wuerfelchronist/shared';
import { newId, useDocs, type Doc } from './docs';
import { store, type LocalStore } from './store';

/** Kämpfer aus Bibliothekseinträgen und Helden bauen; laufende Sitzung finden und fortschreiben. */

export function kaempferAusEintrag(e: Pick<LibraryEntry, 'id' | 'system' | 'data'>, name: string): Kaempfer {
  if (e.system === 'dnd2024') {
    const m = e.data as unknown as dnd2024.DndMonster;
    const hp = m.hp ?? 1;
    const dex = m.abilities?.dex ?? 10;
    return { id: crypto.randomUUID(), name, seite: 'gegner', ref: e.id, ini: null, iniBasis: m.initiative ?? dnd2024.abilityModifier(dex), lp: hp, lpMax: hp, ap: null, apMax: null, rs: m.ac ?? 0, zustaende: [], besiegt: false };
  }
  const k = e.data as unknown as dsa5.Dsa5Kreatur;
  const fehlt = dsa5.fehlendeKampfwerte(k);
  if (fehlt.length || k.lep == null) throw new Error(name + ' · ' + fehlt.join(', '));
  const lep = k.lep;
  const iniBasis = Number.parseInt(k.ini!, 10);
  const ap = k.asp ?? k.kap ?? null;
  return { id: crypto.randomUUID(), name, seite: 'gegner', ref: e.id, ini: null, iniBasis, lp: lep, lpMax: lep, ap, apMax: ap, rs: k.rs ?? 0, zustaende: [], besiegt: false };
}

export function kaempferAusHeld(id: string, h: dsa5.Dsa5Held): Kaempfer {
  const rs = Math.max(0, ...h.ausruestung.map((g) => g.ruestung?.rs ?? 0));
  const ap = h.abgeleitet.asp ?? h.abgeleitet.kap;
  return { id: crypto.randomUUID(), name: h.name, seite: 'held', ref: id, ini: null, iniBasis: h.abgeleitet.ini, lp: h.abgeleitet.lep, lpMax: h.abgeleitet.lep, ap, apMax: ap, rs, zustaende: [], besiegt: false };
}

/** Gegner einer Begegnung: Anzahl > 1 wird durchnummeriert. */
export async function gegnerAusBegegnung(b: Begegnung, db: LocalStore = store): Promise<Kaempfer[]> {
  const out: Kaempfer[] = [];
  for (const g of b.gegner) {
    const entry = g.werte ? { id: g.libraryId, system: 'dsa5' as const, data: g.werte } : (await db.library.get(g.libraryId))?.entry;
    if (!entry) throw new Error(g.name);
    for (let i = 1; i <= g.anzahl; i++) out.push(kaempferAusEintrag(entry, g.anzahl > 1 ? `${g.name} ${i}` : g.name));
  }
  return out;
}

export function kaempferAusDndHeld(id: string, h: dnd2024.DndHeld): Kaempfer {
  return { id: crypto.randomUUID(), name: h.name, seite: 'held', ref: id, ini: null, iniBasis: dnd2024.initiative(h), lp: h.tpMax, lpMax: h.tpMax, ap: null, apMax: null, rs: h.rk, zustaende: [], besiegt: false };
}

export async function heldenKaempfer(abenteuer: Abenteuer, db: LocalStore = store): Promise<Kaempfer[]> {
  const docs = await db.docs.bulkGet(abenteuer.heldIds);
  return docs
    .filter((d) => d && !d.deleted && d.type === 'held' && d.system === abenteuer.system)
    .map((d) => (d!.system === 'dnd2024'
      ? kaempferAusDndHeld(d!.id, (d!.data as unknown as { held: dnd2024.DndHeld }).held)
      : kaempferAusHeld(d!.id, (d!.data as unknown as { held: dsa5.Dsa5Held }).held)));
}

export function useAktiveSitzung(abenteuerId: string | null): Doc<Sitzung> | null {
  const list = useDocs<Sitzung>('sitzung', abenteuerId ?? '__keins__');
  const offen = list.filter((s) => !s.data.ende).sort((a, b) => b.data.start.localeCompare(a.data.start));
  return offen[0] ?? null;
}

export async function sitzungStarten(abenteuer: Doc<Abenteuer>, ersteSzeneId: string | null, db: LocalStore = store): Promise<string> {
  return db.transaction('rw', db.docs, async () => {
    const kinder = await db.docs.where('parentId').equals(abenteuer.id).toArray();
    const sitzungen = kinder
      .filter((d) => d.type === 'sitzung' && !d.deleted)
      .map((d) => ({ id: d.id, data: d.data as unknown as Sitzung }))
      .sort((a, b) => b.data.start.localeCompare(a.data.start));
    // Doppelklick oder eine zweite Ansicht darf keinen zweiten offenen Spielabend erzeugen.
    const offen = sitzungen.find((s) => !s.data.ende);
    if (offen) return offen.id;
    const vorher = sitzungen[0]?.data;
    const fortgesetzteSzene = vorher?.kampf && vorher.aktuelleSzeneId && kinder.some((d) => d.id === vorher.aktuelleSzeneId && d.type === 'szene' && !d.deleted)
      ? vorher.aktuelleSzeneId : ersteSzeneId;
    const id = newId('sitzung');
    const jetzt = new Date().toISOString();
    await db.saveDoc({ type: 'sitzung', id, parentId: abenteuer.id, system: abenteuer.data.system, deleted: false, data: Sitzung.parse({
      start: jetzt,
      aktuelleSzeneId: fortgesetzteSzene,
      besuchteSzenen: fortgesetzteSzene ? [fortgesetzteSzene] : [],
      heldenZustaende: vorher ? heldenZustaendeSichern(vorher) : [],
      // Ein Spielabend darf mitten im Kampf pausieren. Der alte Abend behält seinen Snapshot.
      kampf: vorher?.kampf ?? null,
    }) });
    return id;
  });
}

export function ereignis(art: Ereignis['art'], text: string, ref?: string): Ereignis {
  return { zeit: new Date().toISOString(), art, text, ref };
}

export interface TrefferErgebnis {
  abzug: number;
  rs: number;
}

/** Schaden und Log werden aus demselben aktuellen Kämpferstand atomar gespeichert. */
export async function trefferAnwenden(sitzungId: string, kaempferId: string, system: SystemId, wert: number, ignoriereRs = false, db: LocalStore = store): Promise<TrefferErgebnis> {
  if (!Number.isFinite(wert) || wert < 0) throw new Error('Schaden muss eine nichtnegative Zahl sein.');
  let ergebnis: TrefferErgebnis | undefined;
  await db.updateDoc(sitzungId, (data) => {
    const s = data as unknown as Sitzung;
    const kaempfer = s.kampf?.kaempfer.find((k) => k.id === kaempferId);
    if (s.ende || !kaempfer) throw new Error('Der Kämpfer ist nicht mehr in einem laufenden Spielabend.');
    const r = schadenAnwenden(kaempfer, system, wert, ignoriereRs);
    ergebnis = { abzug: r.abzug, rs: ignoriereRs ? 0 : kaempfer.rs };
    const text = system === 'dsa5' ? `${kaempfer.name}: ${wert} TP → ${r.abzug} SP` : `${kaempfer.name}: ${r.abzug}`;
    return {
      ...kampfAendern(s, (kampf) => ({ ...kampf, kaempfer: kampf.kaempfer.map((k) => k.id === kaempferId ? r.kaempfer : k) })),
      ereignisse: [...s.ereignisse, ereignis('schaden', text)],
    };
  });
  if (!ergebnis) throw new Error('Der Spielabend ist nicht mehr verfügbar.');
  return ergebnis;
}

export async function kampfStarten(sitzungId: string, kaempfer: Kaempfer[], begegnungId: string | null, titel: string, db: LocalStore = store): Promise<boolean> {
  let gestartet = false;
  await db.updateDoc(sitzungId, (data) => {
    const s = data as unknown as Sitzung;
    // Auch bei veralteter UI oder zwei gleichzeitigen Klicks wird kein bestehender Kampf ersetzt.
    if (s.kampf || s.ende) return s;
    const stand = new Map(heldenZustaendeSichern(s).map((k) => [k.ref, k]));
    const vorbereitet = kaempfer.map((k) => k.seite === 'held' && k.ref ? kaempferMitZustand(k, stand.get(k.ref)) : k);
    gestartet = true;
    return {
      ...s,
      kampf: Kampf.parse({ phase: 'initiative', kaempfer: vorbereitet, begegnungId }),
      ereignisse: [...s.ereignisse, ereignis('kampf-start', titel, begegnungId ?? undefined)],
    };
  });
  return gestartet;
}

export async function sitzungBeenden(sitzungId: string, db: LocalStore = store): Promise<void> {
  await db.updateDoc(sitzungId, (data) => {
    const s = data as unknown as Sitzung;
    if (s.ende) return data;
    return {
      ...s,
      heldenZustaende: heldenZustaendeSichern(s),
      ende: new Date().toISOString(),
      ereignisse: [...s.ereignisse, ereignis('notiz', 'Spielabend beendet')],
    };
  });
}
