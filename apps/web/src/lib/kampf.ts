import { dnd2024, dsa5, Kampf, Sitzung, type Abenteuer, type Begegnung, type Ereignis, type Kaempfer, type LibraryEntry } from '@slz/shared';
import { newId, saveData, updateData, useDocs, type Doc } from './docs';
import { store } from './store';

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
export async function gegnerAusBegegnung(b: Begegnung): Promise<Kaempfer[]> {
  const out: Kaempfer[] = [];
  for (const g of b.gegner) {
    const e = (await store.library.get(g.libraryId))?.entry;
    if (!e) continue;
    for (let i = 1; i <= g.anzahl; i++) out.push(kaempferAusEintrag(e, g.anzahl > 1 ? `${g.name} ${i}` : g.name));
  }
  return out;
}

export function kaempferAusDndHeld(id: string, h: dnd2024.DndHeld): Kaempfer {
  return { id: crypto.randomUUID(), name: h.name, seite: 'held', ref: id, ini: null, iniBasis: dnd2024.initiative(h), lp: h.tpMax, lpMax: h.tpMax, ap: null, apMax: null, rs: h.rk, zustaende: [], besiegt: false };
}

export async function heldenKaempfer(abenteuer: Abenteuer): Promise<Kaempfer[]> {
  const docs = await store.docs.bulkGet(abenteuer.heldIds);
  return docs
    .filter((d) => d && !d.deleted)
    .map((d) => (d!.system === 'dnd2024'
      ? kaempferAusDndHeld(d!.id, (d!.data as unknown as { held: dnd2024.DndHeld }).held)
      : kaempferAusHeld(d!.id, (d!.data as unknown as { held: dsa5.Dsa5Held }).held)));
}

export function useAktiveSitzung(abenteuerId: string | null): Doc<Sitzung> | null {
  const list = useDocs<Sitzung>('sitzung', abenteuerId ?? '__keins__');
  const offen = list.filter((s) => !s.data.ende).sort((a, b) => b.data.start.localeCompare(a.data.start));
  return offen[0] ?? null;
}

export async function sitzungStarten(abenteuer: Doc<Abenteuer>, ersteSzeneId: string | null): Promise<string> {
  const id = newId('sitzung');
  const jetzt = new Date().toISOString();
  await saveData('sitzung', id, abenteuer.id, abenteuer.data.system, Sitzung.parse({
    start: jetzt,
    aktuelleSzeneId: ersteSzeneId,
    besuchteSzenen: ersteSzeneId ? [ersteSzeneId] : [],
  }));
  return id;
}

export function ereignis(art: Ereignis['art'], text: string, ref?: string): Ereignis {
  return { zeit: new Date().toISOString(), art, text, ref };
}

export async function kampfStarten(sitzungId: string, kaempfer: Kaempfer[], begegnungId: string | null, titel: string): Promise<void> {
  await updateData<Sitzung>(sitzungId, (s) => ({
    ...s,
    kampf: Kampf.parse({ kaempfer, begegnungId }),
    ereignisse: [...s.ereignisse, ereignis('kampf-start', titel, begegnungId ?? undefined)],
  }));
}
