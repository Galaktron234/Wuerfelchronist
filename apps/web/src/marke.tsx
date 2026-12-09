import type { Locale } from '@wuerfelchronist/shared';

/** Name, Untertitel und Zeichen der App (Würfelchronist). */

export const APP_NAME: Record<Locale, string> = { de: 'Würfelchronist', en: 'Würfelchronist' };
export const APP_UNTERTITEL: Record<Locale, string> = { de: 'Spielleiten mit echten Würfeln.', en: 'Run your table with real dice.' };

const KANTEN = 'M60 32 L60 12 M60 32 L19 36 M60 32 L101 36 M85 77 L101 36 M85 77 L101 84 M85 77 L60 108 M35 77 L19 36 M35 77 L19 84 M35 77 L60 108';

/**
 * Hauptzeichen (A): Zwanzigseiter mit Feder dahinter und der 20.
 * Für große Darstellung: Anmeldung, Druck.
 */
export function ZeichenGross({ size = 120, label }: { size?: number; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" fill="none" strokeLinecap="round" strokeLinejoin="round" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d="M113 7 L12 108" stroke="var(--marke-tinte, #7A1F1F)" strokeWidth="2.5" />
      <path d="M117 3 C101 5 85 17 75 35 C89 31 105 21 117 3 Z" fill="var(--marke-grund, #FBF6EA)" stroke="var(--marke-tinte, #7A1F1F)" strokeWidth="2.5" />
      <path d="M104 12 L86 28 M110 10 L92 26" stroke="var(--marke-gold, #B08A3E)" strokeWidth="1.5" />
      <path d="M12 108 L17 98 L21 102 Z" fill="var(--marke-tinte, #7A1F1F)" stroke="var(--marke-tinte, #7A1F1F)" strokeWidth="2" />
      <path d="M60 12 L101 36 L101 84 L60 108 L19 84 L19 36 Z" fill="var(--marke-grund, #FBF6EA)" stroke="var(--marke-tinte, #7A1F1F)" strokeWidth="4" />
      <path d="M60 32 L85 77 L35 77 Z" stroke="var(--marke-gold, #B08A3E)" strokeWidth="3" />
      <path d={KANTEN} stroke="var(--marke-tinte, #7A1F1F)" strokeWidth="2" />
      <text x="60" y="66" textAnchor="middle" fontFamily="Cinzel, serif" fontSize="17" fontWeight="700" fill="var(--marke-tinte, #7A1F1F)">20</text>
    </svg>
  );
}

/** Kleines Zeichen: Zwanzigseiter mit Kanten, ohne Feder. Für Seitenleiste und kleine Flächen. */
export function ZeichenKlein({ size = 32, farbe = 'currentColor' }: { size?: number; farbe?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M60 10 L103 35 L103 85 L60 110 L17 85 L17 35 Z" stroke={farbe} strokeWidth="7" />
      <path d="M60 30 L60 10 M60 30 L17 35 M60 30 L103 35 M88 78 L103 35 M88 78 L103 85 M88 78 L60 110 M32 78 L17 35 M32 78 L17 85 M32 78 L60 110" stroke={farbe} strokeWidth="4" />
      <path d="M60 30 L88 78 L32 78 Z" stroke={farbe} strokeWidth="6" />
    </svg>
  );
}

/** Siegel (C): Stempel für Druckansichten. */
export function ZeichenSiegel({ size = 48 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="60" cy="60" r="55" stroke="#7A1F1F" strokeWidth="5" strokeDasharray="4 3.5" />
      <circle cx="60" cy="60" r="46" stroke="#B08A3E" strokeWidth="2" />
      <path d="M60 24 L91 42 L91 78 L60 96 L29 78 L29 42 Z" fill="#FBF6EA" stroke="#7A1F1F" strokeWidth="3.5" />
      <path d="M60 38 L79 71 L41 71 Z" stroke="#7A1F1F" strokeWidth="2.5" />
      <text x="60" y="64" textAnchor="middle" fontFamily="Cinzel, serif" fontSize="13" fontWeight="700" fill="#7A1F1F">20</text>
    </svg>
  );
}
