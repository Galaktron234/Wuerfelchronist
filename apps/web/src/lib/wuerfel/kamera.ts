import { store, type LocalStore } from '../store';
import type { Bild } from './bild';
import { STANDARD, type Einstellungen } from './erkennung';

/**
 * Einstellungen und Bild der leeren Schale gelten nur für dieses Gerät und diese
 * Kamera. Sie werden deshalb lokal gespeichert und nicht abgeglichen. Das Kamerabild
 * selbst verlässt das Gerät nie.
 */

/** Arbeitsbreite der Erkennung in Pixeln. */
export const ARBEITS_BREITE = 320;

export interface KameraEinstellungen extends Einstellungen {
  geraetId: string | null;
  /** Optional switch for low-memory or unsupported devices. Defaults to enabled. */
  modellAus?: boolean;
}

const SCHLUESSEL = 'wuerfelchronist.wuerfelkamera';
const HINTERGRUND = 'wuerfelkamera.hintergrund';

export function einstellungenLaden(konto?: string): KameraEinstellungen {
  try {
    const roh = JSON.parse((konto ? localStorage.getItem(`${SCHLUESSEL}.${konto}`) : null) ?? 'null') as Partial<KameraEinstellungen> | null;
    return { ...STANDARD, geraetId: null, ...(roh ?? {}) };
  } catch {
    return { ...STANDARD, geraetId: null };
  }
}

export function einstellungenSpeichern(e: KameraEinstellungen, konto: string): void {
  localStorage.setItem(`${SCHLUESSEL}.${konto}`, JSON.stringify(e));
}

/** Bildausschnitt und Würfelgröße gelten nur für die eingemessene Kamera. */
export function kameraWechsel(e: KameraEinstellungen, geraetId: string | null): KameraEinstellungen {
  return geraetId === e.geraetId ? e : { ...e, geraetId, bereich: { ...STANDARD.bereich }, wuerfelFlaeche: null };
}

function zuBase64(daten: Uint8ClampedArray): string {
  let s = '';
  for (let i = 0; i < daten.length; i += 0x8000) s += String.fromCharCode(...daten.subarray(i, i + 0x8000));
  return btoa(s);
}

function ausBase64(text: string): Uint8ClampedArray {
  const s = atob(text);
  const daten = new Uint8ClampedArray(s.length);
  for (let i = 0; i < s.length; i++) daten[i] = s.charCodeAt(i);
  return daten;
}

export async function hintergrundLaden(db: LocalStore = store): Promise<Bild | null> {
  const roh = await db.getMeta<string>(HINTERGRUND, '');
  if (!roh) return null;
  try {
    const { breite, hoehe, daten } = JSON.parse(roh) as { breite: number; hoehe: number; daten: string };
    return { breite, hoehe, daten: ausBase64(daten) };
  } catch {
    return null;
  }
}

export async function hintergrundSpeichern(bild: Bild | null, db: LocalStore = store): Promise<void> {
  await db.setMeta(HINTERGRUND, bild ? JSON.stringify({ breite: bild.breite, hoehe: bild.hoehe, daten: zuBase64(bild.daten) }) : '');
}

/** Aktuelles Videobild verkleinert als Bild für die Erkennung. */
export function bildAusVideo(video: HTMLVideoElement, leinwand: HTMLCanvasElement, breite = ARBEITS_BREITE): Bild | null {
  if (!video.videoWidth || !video.videoHeight) return null;
  const hoehe = Math.round((video.videoHeight / video.videoWidth) * breite);
  if (leinwand.width !== breite || leinwand.height !== hoehe) {
    leinwand.width = breite;
    leinwand.height = hoehe;
  }
  const ctx = leinwand.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, breite, hoehe);
  const d = ctx.getImageData(0, 0, breite, hoehe);
  return { breite, hoehe, daten: d.data };
}
