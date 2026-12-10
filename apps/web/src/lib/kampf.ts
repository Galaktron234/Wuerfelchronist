import { dnd2024, dsa5, heldenZustaendeSichern, kaempferMitZustand, Kampf, Sitzung, type Abenteuer, type Begegnung, type Ereignis, type Kaempfer, type LibraryEntry } from '@wuerfelchronist/shared';
import { newId, useDocs, type Doc } from './docs';
import { store, type LocalStore } from './store';

/** Kämpfer aus Bibliothekseinträgen und Helden bauen; laufende Sitzung finden und fortschreiben. */

export function kaempferAusEintrag(e: LibraryEntry, name: string): Kaempfer {
  if (e.system === 'dnd2024') {
    const m = e.data as unknown as dnd2024.DndMonster;
    const hp = m.hp ?? 1;
    const dex = m.abilities?.dex ?? 10;
    return { id: crypto.randomUUID(), name, seite: 'gegner', ref: e.id, ini: null, iniBasis: m.initiative ?? dnd2024.abilityModifier(dex), lp: hp, lpMax: hp, ap: null, apMax: null, rs: m.ac ?? 0, zustaende: [], besiegt: false };
  }
  const k = e.data as unknown as dsa5.Dsa5Kreatur;
  const lep = k.lep ?? 1;
  const iniBasis = Number.parseInt(String(k.ini ?? '').trim(), 10);
  const ap = k.asp ?? k.kap ?? null;
  return { id: crypto.randomUUID(), name, seite: 'gegner', ref: e.id, ini: null, iniBasis: Number.isNaN(iniBasis) ? 0 : iniBasis, lp: lep, lpMax: lep, ap, apMax: ap, rs: k.rs ?? 0, zustaende: [], besiegt: false };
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
    const e = (await db.library.get(g.libraryId))?.entry;
    if (!e) continue;
    for (let i = 1; i <= g.anzahl; i++) out.push(kaempferAusEintrag(e, g.anzahl > 1 ? `${g.name} ${i}` : g.name));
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
