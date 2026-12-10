/**
 * Themes pro Abenteuer. Jedes Theme setzt CSS-Variablen; die Oberfläche nutzt nur diese.
 * Gedämpfte Papier-, Tinten- und Erdtöne; Theme-IDs bleiben für gespeicherte Abenteuer stabil.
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
    description: 'Helles Pergament, Tinte, Siegelrot',
    bg: '#F5F1E8',
    panel: '#FCFAF5',
    line: '#D9D2C4',
    ink: '#292720',
    muted: '#666055',
    accent: '#763D32',
    onAccent: '#FCFAF5',
    nav: '#EDE8DE',
    onNav: '#292720',
    warnBg: '#F0E4CC',
    warnInk: '#674718',
    okInk: '#475B44',
    headFont: "'EB Garamond', Georgia, serif",
  },
  {
    id: 'finsterwald',
    name: 'Finsterwald',
    description: 'Dunkles Moos, Kreide, Messing',
    bg: '#20251F',
    panel: '#272C25',
    line: '#4C5145',
    ink: '#ECE9DE',
    muted: '#B9BBAA',
    accent: '#C8B58D',
    onAccent: '#20251F',
    nav: '#1C211B',
    onNav: '#ECE9DE',
    warnBg: '#3D3323',
    warnInk: '#E8C994',
    okInk: '#B3C49C',
    headFont: "'EB Garamond', Georgia, serif",
  },
  {
    id: 'kueste',
    name: 'Küste',
    description: 'Kalk, Treibholz, Seegrün',
    bg: '#EEEFE8',
    panel: '#FAFBF7',
    line: '#CDD2C7',
    ink: '#26332D',
    muted: '#5B655C',
    accent: '#38574E',
    onAccent: '#FAFBF7',
    nav: '#E3E8E1',
    onNav: '#26332D',
    warnBg: '#F0E4CC',
    warnInk: '#674718',
    okInk: '#475B44',
    headFont: "'EB Garamond', Georgia, serif",
  },
  {
    id: 'duester',
    name: 'Düster',
    description: 'Asche, warmer Stein, Kupfer',
    bg: '#24211F',
    panel: '#2D2926',
    line: '#514943',
    ink: '#F0E9DF',
    muted: '#C2B5A7',
    accent: '#D3A28C',
    onAccent: '#24211F',
    nav: '#211E1C',
    onNav: '#F0E9DF',
    warnBg: '#3D3323',
    warnInk: '#E8C994',
    okInk: '#B3C49C',
    headFont: "'EB Garamond', Georgia, serif",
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
  root.style.colorScheme = luminance(theme.bg) < 0.18 ? 'dark' : 'light';
  if (root === root.ownerDocument.documentElement) root.ownerDocument.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.nav);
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
    ['Gedämpfter Text auf Hintergrund', t.muted, t.bg],
    ['Akzenttext auf Fläche', t.accent, t.panel],
    ['Akzenttext auf Hintergrund', t.accent, t.bg],
    ['Bestätigung auf Fläche', t.okInk, t.panel],
    ['Bestätigung auf Hintergrund', t.okInk, t.bg],
    ['Schrift auf Akzent', t.onAccent, t.accent],
    ['Navigation', t.onNav, t.nav],
    ['Warnung', t.warnInk, t.warnBg],
  ];
  return pairs.filter(([, a, b]) => contrastRatio(a, b) < 4.5).map(([n]) => n);
}
