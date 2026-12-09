import { gueltigeSeiten, type WuerfelArt } from './lesen';

/** Bestätigte Werte enthalten keine Bilder. W100 ist das zusammengeführte Ergebnis zweier W10. */
export interface WurfWert {
  art: WuerfelArt | 'w100';
  wert: number;
}

export function gueltigerWert(art: WurfWert['art'], wert: number): boolean {
  return Number.isInteger(wert) && (art === 'w100' ? wert >= 1 && wert <= 100 : gueltigeSeiten(art).includes(wert));
}

/** Der normale W10 speichert seine 0-Seite als 10; beim W100 liefert sie die Einerziffer 0. */
export function w100Wert(zehner: number, einer: number): number {
  if (!gueltigerWert('w10z', zehner) || !gueltigerWert('w10', einer))
    throw new RangeError('Ein W100 benötigt einen Zehnerwert 00–90 und einen Einerwürfel mit Wert 1–10 (10 = 0).');
  const summe = zehner + einer % 10;
  return summe === 0 ? 100 : summe;
}

/** Vorteil/Nachteil dürfen keine überzähligen oder fehlenden Würfel still verwerfen. */
export function d20Wert(werte: readonly number[], modus: 'normal' | 'vorteil' | 'nachteil'): number {
  if (!['normal', 'vorteil', 'nachteil'].includes(modus)) throw new RangeError('Unbekannter Wurfmodus.');
  const anzahl = modus === 'normal' ? 1 : 2;
  if (werte.length !== anzahl || werte.some((wert) => !gueltigerWert('w20', wert)))
    throw new RangeError(`Dieser Wurf benötigt genau ${anzahl} gültige W20.`);
  return modus === 'vorteil' ? Math.max(...werte) : modus === 'nachteil' ? Math.min(...werte) : werte[0]!;
}

export function artLabel(art: WurfWert['art'], locale: 'de' | 'en' = 'de'): string {
  if (art === 'w10z') return locale === 'de' ? 'W10 Zehner (00–90)' : 'd10 tens (00–90)';
  return (locale === 'de' ? 'W' : 'd') + art.slice(1);
}

/** Einzelwerte bleiben sichtbar: wichtig für DSA-Reihenfolge und Vorteil/Nachteil. */
export function wurfText(wuerfel: readonly WurfWert[], locale: 'de' | 'en' = 'de'): string {
  if (!wuerfel.length || wuerfel.some((w) => !gueltigerWert(w.art, w.wert)))
    throw new RangeError('Der Wurf enthält keine gültigen bestätigten Werte.');
  return wuerfel.map(({ art, wert }) => `${artLabel(art, locale)}: ${art === 'w10z' ? String(wert).padStart(2, '0') : wert}`).join(' · ');
}
