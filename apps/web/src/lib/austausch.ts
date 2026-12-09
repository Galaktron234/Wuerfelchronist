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
import { store } from './store';

/** Export und Import als Datei. Läuft vollständig im Browser und damit auch offline. */

async function alleDocs(): Promise<ExportDoc[]> {
  const docs = await store.docs.filter((d) => !d.deleted).toArray();
  return docs.map((d) => ({ id: d.id, type: d.type, system: d.system, parentId: d.parentId, data: d.data }));
}

async function eigeneBibliothek(): Promise<LibraryEntry[]> {
  return (await store.library.filter((x) => x.entry.origin !== 'regeldaten').toArray()).map((x) => x.entry);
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
async function fehlendeEintraege(docs: ExportDoc[]): Promise<LibraryEntry[]> {
  const kandidaten = [...zeichenketten(docs.map((d) => d.data))].filter((x) => /^(dsa5|dnd2024):/.test(x));
  const lokal = await store.library.bulkGet(kandidaten);
  const fehlen = kandidaten.filter((_, i) => !lokal[i]);
  const geholt = await Promise.all(
    fehlen.map((id) => api<{ entry: LibraryEntry }>(`/api/library/${encodeURIComponent(id)}`).then((r) => r.entry).catch(() => null)),
  );
  return geholt.filter((e): e is LibraryEntry => !!e);
}

export async function abenteuerExportieren(abenteuerId: string): Promise<void> {
  const docs = abenteuerSammeln(await alleDocs(), abenteuerId);
  const titel = String(docs.find((d) => d.id === abenteuerId)?.data.name ?? 'abenteuer');
  const eigene = [...(await eigeneBibliothek()), ...(await fehlendeEintraege(docs))];
  herunterladen({
    format: AUSTAUSCH_FORMAT, version: AUSTAUSCH_VERSION, art: 'abenteuer', titel, exportiertAm: new Date().toISOString(),
    docs, bibliothek: bibliothekSammeln(docs, eigene),
  });
}

export async function backupExportieren(titel: string): Promise<void> {
  const docs = await alleDocs();
  herunterladen({
    format: AUSTAUSCH_FORMAT, version: AUSTAUSCH_VERSION, art: 'backup', titel, exportiertAm: new Date().toISOString(),
    docs, bibliothek: await eigeneBibliothek(),
  });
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

async function ausfuehren(plan: ImportPlan, bibliothek: LibraryEntry[]): Promise<ImportErgebnis> {
  await store.transaction('rw', store.docs, async () => {
    for (const d of plan.docs) await store.saveDoc({ ...d, deleted: false });
  });
  // Eigene Werteblöcke: auf den Server, damit sie auf allen Geräten da sind; offline zunächst nur lokal.
  let neu = 0;
  let nurLokal = 0;
  for (const e of bibliothek) {
    if (await store.library.get(e.id)) continue;
    neu++;
    try {
      await api(`/api/library/${encodeURIComponent(e.id)}`, { method: 'PUT', body: e });
    } catch {
      nurLokal++;
    }
    await store.library.put({ id: e.id, system: e.system, kind: e.kind, name: e.name, entry: e });
  }
  return { angelegt: plan.docs.length, uebersprungen: plan.uebersprungen, bibliothek: neu, bibliothekNurLokal: nurLokal, abenteuerId: plan.abenteuerId };
}

export async function abenteuerImportieren(a: Austausch, zielKampagneId: string | null): Promise<ImportErgebnis> {
  const vorhanden = new Set((await store.docs.filter((d) => !d.deleted).primaryKeys()) as string[]);
  return ausfuehren(abenteuerImportPlanen(a, vorhanden, newId, zielKampagneId), a.bibliothek);
}

export async function backupEinspielen(a: Austausch, ueberschreiben: boolean): Promise<ImportErgebnis> {
  const vorhanden = new Set((await store.docs.filter((d) => !d.deleted).primaryKeys()) as string[]);
  return ausfuehren(backupImportPlanen(a, vorhanden, ueberschreiben), a.bibliothek);
}
