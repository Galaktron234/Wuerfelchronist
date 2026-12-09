import {
  abenteuerImportPlanen,
  abenteuerSammeln,
  Austausch,
  AUSTAUSCH_FORMAT,
  AUSTAUSCH_VERSION,
  austauschDateiname,
  backupImportPlanen,
  bibliothekSammeln,
  type ExportDoc,
  type ImportPlan,
  type LibraryEntry,
  zeichenketten,
} from '@slz/shared';
import { api } from './api';
import { newId } from './docs';
import { legacyRecoveryData, store, type LocalStore } from './store';
import { syncLibrary } from './sync';

/** Export und Import als Datei. Läuft vollständig im Browser und damit auch offline. */

async function alleDocs(target: LocalStore): Promise<ExportDoc[]> {
  const docs = await target.docs.filter((d) => !d.deleted).toArray();
  return docs.map((d) => ({ id: d.id, type: d.type, system: d.system, parentId: d.parentId, data: d.data }));
}

async function eigeneBibliothek(target: LocalStore): Promise<LibraryEntry[]> {
  return (await target.library.filter((x) => x.entry.origin !== 'regeldaten').toArray()).map((x) => x.entry);
}

function herunterladen(inhalt: Austausch) {
  const blob = new Blob([JSON.stringify(inhalt, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = austauschDateiname(inhalt.titel);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Verwendete Bibliothekseinträge, die lokal (noch) fehlen, vom Server holen. */
async function fehlendeEintraege(docs: ExportDoc[], target: LocalStore): Promise<LibraryEntry[]> {
  const kandidaten = [...zeichenketten(docs.map((d) => d.data))].filter((x) => /^(dsa5|dnd2024):/.test(x));
  const lokal = await target.library.bulkGet(kandidaten);
  const fehlen = kandidaten.filter((_, i) => !lokal[i]);
  const geholt = await Promise.all(
    fehlen.map((id) => api<{ entry: LibraryEntry }>(`/api/library/${encodeURIComponent(id)}`).then((r) => r.entry).catch(() => null)),
  );
  return geholt.filter((e): e is LibraryEntry => !!e);
}

export async function abenteuerExportieren(abenteuerId: string): Promise<void> {
  const target = store;
  const docs = abenteuerSammeln(await alleDocs(target), abenteuerId);
  const titel = String(docs.find((d) => d.id === abenteuerId)?.data.name ?? 'abenteuer');
  const eigene = [...(await eigeneBibliothek(target)), ...(await fehlendeEintraege(docs, target))];
  herunterladen({
    format: AUSTAUSCH_FORMAT, version: AUSTAUSCH_VERSION, art: 'abenteuer', titel, exportiertAm: new Date().toISOString(),
    docs, bibliothek: bibliothekSammeln(docs, eigene),
  });
}

export async function backupExportieren(titel: string): Promise<void> {
  const target = store;
  const docs = await alleDocs(target);
  herunterladen({
    format: AUSTAUSCH_FORMAT, version: AUSTAUSCH_VERSION, art: 'backup', titel, exportiertAm: new Date().toISOString(),
    docs, bibliothek: await eigeneBibliothek(target),
  });
}

/** Administrator-triggered rescue of unassigned data from an older shared device store. */
export async function legacyExportieren(): Promise<void> {
  const data = await legacyRecoveryData();
  herunterladen({ format: AUSTAUSCH_FORMAT, version: AUSTAUSCH_VERSION, art: 'backup',
    titel: 'Würfelchronist Geräte-Rettung', exportiertAm: new Date().toISOString(), ...data });
}

export class DateiFehler extends Error {}

export async function dateiLesen(datei: File): Promise<Austausch> {
  let roh: unknown;
  try {
    roh = JSON.parse(await datei.text());
  } catch {
    throw new DateiFehler('json');
  }
  const r = Austausch.safeParse(roh);
  if (!r.success) throw new DateiFehler('format');
  return r.data;
}

export interface ImportErgebnis {
  angelegt: number;
  uebersprungen: number;
  bibliothek: number;
  bibliothekNurLokal: number;
  abenteuerId: string | null;
}

async function ausfuehren(target: LocalStore, plan: ImportPlan, bibliothek: LibraryEntry[], ueberschreiben = false): Promise<ImportErgebnis> {
  let neu = 0;
  // Persist documents and the upload queue together, before any network request.
  await target.transaction('rw', target.docs, target.library, async () => {
    for (const d of plan.docs) await target.saveDoc({ ...d, deleted: false });
    for (const e of bibliothek) {
      const existing = await target.library.get(e.id);
      if (e.origin === 'regeldaten' || existing?.entry.origin === 'regeldaten' || (existing && !ueberschreiben)) continue;
      await target.saveLibrary(e);
      neu++;
    }
  });
  try { await syncLibrary(target); } catch { /* persistent queue is retried by normal synchronization */ }
  const nurLokal = (await target.library.bulkGet(bibliothek.map((e) => e.id))).filter((e) => e?.dirty === 1).length;
  return { angelegt: plan.docs.length, uebersprungen: plan.uebersprungen, bibliothek: neu, bibliothekNurLokal: nurLokal, abenteuerId: plan.abenteuerId };
}

export async function abenteuerImportieren(a: Austausch, zielKampagneId: string | null): Promise<ImportErgebnis> {
  const target = store;
  const vorhanden = new Set((await target.docs.filter((d) => !d.deleted).primaryKeys()) as string[]);
  return ausfuehren(target, abenteuerImportPlanen(a, vorhanden, newId, zielKampagneId), a.bibliothek);
}

export async function backupEinspielen(a: Austausch, ueberschreiben: boolean): Promise<ImportErgebnis> {
  const target = store;
  const vorhanden = new Set((await target.docs.filter((d) => !d.deleted).primaryKeys()) as string[]);
  return ausfuehren(target, backupImportPlanen(a, vorhanden, ueberschreiben), a.bibliothek, ueberschreiben);
}
