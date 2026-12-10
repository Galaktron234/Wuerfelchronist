import type { Ereignis, Sitzung } from '@wuerfelchronist/shared';
import type { LocalDoc, LocalStore } from '../store';
import { gueltigerWert, wurfText, type WurfWert } from './werte';

/** Nur vom SL bestätigte Werte gelangen in diesen kontogetrennten Gerätespeicher. */
export interface BestaetigterWurf {
  id: string;
  zeit: string;
  sitzungId: string | null;
  /** Würfe ohne Spielabend bleiben bei dem Abenteuer, in dem sie bestätigt wurden. */
  abenteuerId?: string;
  spieler: string;
  heldId: string | null;
  /** Links nach rechts; ein bewusst gebildeter Prozentwurf steht hier als einzelner W100. */
  wuerfel: WurfWert[];
  verwendet: boolean;
  verwendung?: string;
}

export type WurfBestaetigung = Omit<BestaetigterWurf, 'verwendet' | 'verwendung'> & { locale?: 'de' | 'en' };
const SCHLUESSEL = 'wuerfelkamera.bestaetigte.v1';
const MAX_OFFEN = 200;
const MAX_VERWENDET = 100;

function werteGueltig(wuerfel: WurfWert[]): boolean {
  return wuerfel.length > 0 && wuerfel.length <= 50
    && wuerfel.every((w) => w && w.art !== 'w10z' && gueltigerWert(w.art, w.wert));
}

export async function leseBestaetigteWuerfe(db: LocalStore): Promise<BestaetigterWurf[]> {
  const raw = await db.getMeta<string>(SCHLUESSEL, '[]');
  const queue: unknown = JSON.parse(raw);
  if (!Array.isArray(queue)) throw new Error('Das lokale Würfelprotokoll ist ungültig.');
  return queue as BestaetigterWurf[];
}

async function speichern(db: LocalStore, queue: BestaetigterWurf[]): Promise<void> {
  let history = 0;
  // Offene Werte werden niemals still verdrängt. Verbrauchte Vorschläge bleiben eine Weile sichtbar;
  // ihr dauerhaftes Protokoll steht unabhängig davon im jeweiligen Spielabend.
  await db.setMeta(SCHLUESSEL, JSON.stringify(queue.filter((w) => !w.verwendet || ++history <= MAX_VERWENDET)));
}

async function aktiveSitzung(db: LocalStore, id: string): Promise<LocalDoc> {
  const doc = await db.docs.get(id);
  if (!doc || doc.type !== 'sitzung' || doc.deleted || doc.data.ende)
    throw new Error('Der zugehörige Spielabend läuft nicht mehr.');
  return doc;
}

async function protokollieren(db: LocalStore, doc: LocalDoc, text: string, ref: string): Promise<void> {
  const session = doc.data as unknown as Sitzung;
  const event: Ereignis = { zeit: new Date().toISOString(), art: 'wurf', text, ref };
  await db.saveDoc({ ...doc, data: { ...doc.data, ereignisse: [...(session.ereignisse ?? []), event] } });
}

/** Bestätigung und Spielprotokoll werden gemeinsam gespeichert, auch ohne Internet. */
export async function bestaetigeWurf(db: LocalStore, input: WurfBestaetigung): Promise<BestaetigterWurf> {
  if (!input.id.trim() || input.id.length > 200 || !Number.isFinite(Date.parse(input.zeit)))
    throw new Error('Der Kamerawurf hat keine gültige Kennung oder Zeit.');
  const spieler = input.spieler.trim();
  if (!spieler || spieler.length > 120 || !werteGueltig(input.wuerfel))
    throw new Error('Bitte Spieler und gültige Würfelwerte bestätigen. Prozentwürfel müssen zuerst als Paar zugeordnet werden.');
  const next: BestaetigterWurf = {
    id: input.id, zeit: input.zeit, sitzungId: input.sitzungId, ...(input.abenteuerId ? { abenteuerId: input.abenteuerId } : {}), spieler, heldId: input.heldId,
    wuerfel: input.wuerfel.map(({ art, wert }) => ({ art, wert })), verwendet: false,
  };
  return db.transaction('rw', db.meta, db.docs, async () => {
    const queue = await leseBestaetigteWuerfe(db);
    const existing = queue.find((w) => w.id === next.id);
    if (existing) {
      const { verwendet: _v, verwendung: _z, ...original } = existing;
      const { verwendet: _n, ...request } = next;
      if (JSON.stringify(original) !== JSON.stringify(request)) throw new Error('Dieser Wurf wurde bereits mit anderen Angaben bestätigt.');
      return existing;
    }
    if (queue.filter((w) => !w.verwendet).length >= MAX_OFFEN)
      throw new Error('Zu viele offene Würfe. Bitte zuerst bestätigte Würfe übernehmen oder verwerfen.');
    const abenteuer = next.abenteuerId ? await db.docs.get(next.abenteuerId) : undefined;
    if (next.abenteuerId && (!abenteuer || abenteuer.deleted || abenteuer.type !== 'abenteuer')) throw new Error('Das zugehörige Abenteuer ist nicht mehr verfügbar.');
    if (next.heldId) {
      const held = await db.docs.get(next.heldId);
      if (!held || held.type !== 'held' || held.deleted) throw new Error('Der zugeordnete Held ist nicht mehr verfügbar.');
      if (abenteuer && held.system !== abenteuer.system) throw new Error('Der Held gehört nicht zum gewählten Regelsystem.');
    }
    if (next.sitzungId) {
      const doc = await aktiveSitzung(db, next.sitzungId);
      if (next.abenteuerId && doc.parentId !== next.abenteuerId) throw new Error('Der Spielabend gehört zu einem anderen Abenteuer.');
      const prefix = input.locale === 'en' ? 'Dice camera confirmed' : 'Würfelkamera bestätigt';
      await protokollieren(db, doc, `${prefix} · ${spieler}: ${wurfText(next.wuerfel, input.locale)}`, next.id);
    }
    await speichern(db, [next, ...queue]);
    return next;
  });
}

/** Zieländerung, Protokoll und Verbrauch werden gemeinsam gespeichert oder vollständig zurückgerollt. */
export async function verwendeWurf(db: LocalStore, id: string, sitzungId: string, verwendung: string, locale: 'de' | 'en' = 'de', onSave?: (wurf: BestaetigterWurf) => Promise<void>, signal?: AbortSignal): Promise<BestaetigterWurf> {
  const zweck = verwendung.trim();
  if (!zweck || zweck.length > 240) throw new Error('Bitte den Zweck des Wurfs angeben.');
  const pruefeAbbruch = () => { if (signal?.aborted) throw new Error(locale === 'de' ? 'Die Wurfübernahme wurde abgebrochen.' : 'The roll import was cancelled.'); };
  let abbrechen: (() => void) | undefined;
  const abbruch = () => abbrechen?.();
  signal?.addEventListener('abort', abbruch, { once: true });
  try {
    pruefeAbbruch();
    return await db.transaction('rw', db.meta, db.docs, async (tx) => {
      abbrechen = () => tx.abort();
      pruefeAbbruch();
      const queue = await leseBestaetigteWuerfe(db);
      const value = queue.find((w) => w.id === id);
      if (!value || value.verwendet) throw new Error('Dieser Wurf ist nicht mehr verfügbar oder wurde bereits übernommen.');
      if (value.sitzungId && value.sitzungId !== sitzungId) throw new Error('Dieser Wurf gehört zu einem anderen Spielabend.');
      if (!werteGueltig(value.wuerfel)) throw new Error('Der bestätigte Wurf enthält ungültige Werte.');
      const ziel = await aktiveSitzung(db, sitzungId);
      if (value.abenteuerId && value.abenteuerId !== ziel.parentId) throw new Error('Dieser Wurf gehört zu einem anderen Abenteuer.');
      pruefeAbbruch();
      await onSave?.(value);
      // onSave darf dieselbe Sitzung ändern, etwa die Initiative. Ihr aktueller Stand muss ins Log eingehen.
      const doc = await aktiveSitzung(db, sitzungId);
      pruefeAbbruch();
      const used: BestaetigterWurf = { ...value, sitzungId, verwendet: true, verwendung: zweck };
      const prefix = locale === 'en' ? 'Dice camera used' : 'Würfelkamera übernommen';
      await protokollieren(db, doc, `${prefix} · ${zweck} · ${value.spieler}: ${wurfText(value.wuerfel, locale)}`, id);
      await speichern(db, queue.map((w) => w.id === id ? used : w));
      pruefeAbbruch();
      return used;
    });
  } finally { signal?.removeEventListener('abort', abbruch); }
}

/** Entfernt nur den offenen Vorschlag; der bereits bestätigte Logbucheintrag bleibt erhalten. */
export async function verwerfeWurf(db: LocalStore, id: string): Promise<void> {
  await db.transaction('rw', db.meta, async () => {
    const queue = await leseBestaetigteWuerfe(db);
    await speichern(db, queue.map((w) => w.id === id && !w.verwendet ? { ...w, verwendet: true, verwendung: 'verworfen' } : w));
  });
}
