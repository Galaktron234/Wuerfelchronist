import type { Locale } from '@wuerfelchronist/shared';

/** Name, Untertitel und Zeichen der App (Würfelchronist). */

export const APP_NAME: Record<Locale, string> = { de: 'Würfelchronist', en: 'Würfelchronist' };
export const APP_UNTERTITEL: Record<Locale, string> = {
  de: 'Vorbereitung und Chronik für deinen Spielabend.',
  en: 'Preparation and a record of your game sessions.',
};

function Wuerfelzeichen({ size, farbe = 'currentColor', label }: { size: number; farbe?: string; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={farbe} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d="M12 2.5 21 7.5v9L12 21.5 3 16.5v-9Z" vectorEffect="non-scaling-stroke" />
      <path d="M12 2.5 21 16.5H3Z" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Reduziertes Würfelzeichen; das Wortzeichen trägt die Marke in der Oberfläche. */
export function ZeichenGross({ size = 120, label }: { size?: number; label?: string }) {
  return <Wuerfelzeichen size={size} label={label} />;
}

export function ZeichenKlein({ size = 32, farbe = 'currentColor' }: { size?: number; farbe?: string }) {
  return <Wuerfelzeichen size={size} farbe={farbe} />;
}

/** Siegel (C): Stempel für Druckansichten. */
export function ZeichenSiegel({ size = 48 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="60" cy="60" r="55" stroke="#7A1F1F" strokeWidth="5" strokeDasharray="4 3.5" />
      <circle cx="60" cy="60" r="46" stroke="#B08A3E" strokeWidth="2" />
      <path d="M60 24 L91 42 L91 78 L60 96 L29 78 L29 42 Z" fill="#FBF6EA" stroke="#7A1F1F" strokeWidth="3.5" />
      <path d="M60 38 L79 71 L41 71 Z" stroke="#7A1F1F" strokeWidth="2.5" />
      <text x="60" y="64" textAnchor="middle" fontFamily="'EB Garamond', Georgia, serif" fontSize="13" fontWeight="700" fill="#7A1F1F">20</text>
    </svg>
  );
}
