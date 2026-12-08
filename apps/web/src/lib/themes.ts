/**
 * Themes pro Abenteuer. Jedes Theme setzt CSS-Variablen; die Oberfläche nutzt nur diese.
 * Kontraste werden beim Speichern eines eigenen Themes geprüft (WCAG 2.2 AA).
 */

export interface Theme {
  id: string;
  name: string;
  description: string;
  bg: string;
  panel: string;
  line: string;
  ink: string;
  muted: string;
  accent: string;
  onAccent: string;
  nav: string;
  onNav: string;
  warnBg: string;
  warnInk: string;
  okInk: string;
  headFont: string;
}

export const THEMES: Theme[] = [
  {
    id: 'aventurien',
    name: 'Aventurien',
    description: 'Pergament, Weinrot, Gold',
    bg: '#EFE4CC',
    panel: '#FBF6EA',
    line: '#CDB991',
    ink: '#2B2118',
    muted: '#6B5A45',
    accent: '#7A1F1F',
    onAccent: '#FFF6E5',
    nav: '#2B2118',
    onNav: '#F3EAD7',
    warnBg: '#F9E7BE',
    warnInk: '#5C3D00',
    okInk: '#24502C',
    headFont: "'Cinzel', serif",
  },
  {
    id: 'finsterwald',
    name: 'Finsterwald',
    description: 'Dunkel, Moos, Messing',
    bg: '#15140F',
    panel: '#1F1D17',
    line: '#3D3A2E',
    ink: '#EDE6D6',
    muted: '#B5AA92',
    accent: '#C9A15A',
    onAccent: '#15140F',
    nav: '#0E0D0A',
    onNav: '#EDE6D6',
    warnBg: '#3A2E12',
    warnInk: '#F2D58C',
    okInk: '#9FD3A6',
    headFont: "'Cinzel', serif",
  },
  {
    id: 'kueste',
    name: 'Küste',
    description: 'Salz, Treibholz, Tiefblau',
    bg: '#E4E7E3',
    panel: '#F7F8F5',
    line: '#B8C2C0',
    ink: '#1C2A33',
    muted: '#4D5E66',
    accent: '#1F4E6B',
    onAccent: '#F7F8F5',
    nav: '#1C2A33',
    onNav: '#E4E7E3',
    warnBg: '#F5E6C4',
    warnInk: '#5C3D00',
    okInk: '#24502C',
    headFont: "'EB Garamond', serif",
  },
  {
    id: 'duester',
    name: 'Düster',
    description: 'Asche, Blut, Eisen',
    bg: '#1B1717',
    panel: '#262020',
    line: '#4A3D3D',
    ink: '#F0E6E3',
    muted: '#BFAEA9',
    accent: '#C0463A',
    onAccent: '#FFF6F4',
    nav: '#110E0E',
    onNav: '#F0E6E3',
    warnBg: '#3B2A14',
    warnInk: '#F2D58C',
    okInk: '#9FD3A6',
    headFont: "'Uncial Antiqua', serif",
  },
];

export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement): void {
  const vars: Record<string, string> = {
    '--bg': theme.bg,
    '--panel': theme.panel,
    '--line': theme.line,
    '--ink': theme.ink,
    '--muted': theme.muted,
    '--accent': theme.accent,
    '--on-accent': theme.onAccent,
    '--nav': theme.nav,
    '--on-nav': theme.onNav,
    '--warn-bg': theme.warnBg,
    '--warn-ink': theme.warnInk,
    '--ok-ink': theme.okInk,
    '--head-font': theme.headFont,
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
}

function luminance(hex: string): number {
  const n = hex.replace('#', '');
  const rgb = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255);
  const [r, g, b] = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Paare, die für Lesbarkeit mindestens 4,5:1 erreichen müssen. */
export function themeContrastProblems(t: Theme): string[] {
  const pairs: [string, string, string][] = [
    ['Text auf Fläche', t.ink, t.panel],
    ['Gedämpfter Text auf Fläche', t.muted, t.panel],
    ['Text auf Hintergrund', t.ink, t.bg],
    ['Schrift auf Akzent', t.onAccent, t.accent],
    ['Navigation', t.onNav, t.nav],
    ['Warnung', t.warnInk, t.warnBg],
  ];
  return pairs.filter(([, a, b]) => contrastRatio(a, b) < 4.5).map(([n]) => n);
}
