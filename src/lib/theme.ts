import type { Settings } from '../db/types';

interface AccentVars {
  '--accent': string;
  '--accent-2': string;
  '--on-accent': string;
}

export interface Accent {
  /** Stored in settings.accent. */
  key: string;
  /** [Thai, English] */
  name: [string, string];
  dark: AccentVars;
  light: AccentVars;
}

const accent = (key: string, name: [string, string], d: [string, string, string], l: [string, string, string]): Accent => ({
  key,
  name,
  dark: { '--accent': d[0], '--accent-2': d[1], '--on-accent': d[2] },
  light: { '--accent': l[0], '--accent-2': l[1], '--on-accent': l[2] },
});

/**
 * Accents for the Classic theme set, each with steps for the dark and the light surface. Dark steps are
 * muted (no optical vibration on #121212) and all clear ≥ 6.7:1. Keys are the stored setting values;
 * never change them.
 */
export const ACCENTS: Accent[] = [
  accent('#22d37f', ['มิ้นต์', 'Mint'], ['#86d9a9', '#a8e6cf', '#10261a'], ['#12b76a', '#0fb5a0', '#ffffff']),
  accent('#22c3ee', ['ฟ้า', 'Sky'], ['#8ccbe8', '#b4dcef', '#0c2430'], ['#0891b2', '#0284c7', '#ffffff']),
  accent('#a78bfa', ['ม่วง', 'Lavender'], ['#b9a8ef', '#d4c9f5', '#1d1638'], ['#7c3aed', '#c026d3', '#ffffff']),
  accent('#fb7aa8', ['ชมพู', 'Rose'], ['#ee9fb9', '#f5c2d3', '#3a1422'], ['#db2777', '#ea580c', '#ffffff']),
  accent('#ff9a3d', ['ส้ม', 'Peach'], ['#f0b388', '#f6cfb2', '#33190a'], ['#ea580c', '#d97706', '#ffffff']),
  accent('#facc15', ['เหลือง', 'Sand'], ['#dcc77e', '#e9dba8', '#2b2408'], ['#ca8a04', '#65a30d', '#ffffff']),
];

export const findAccent = (key: string) => ACCENTS.find((a) => a.key === key) ?? ACCENTS[0];

/** Every token a theme set defines (see :root / .dark in index.css). */
export const THEME_VARS = [
  '--bg', '--surface', '--surface-2', '--surface-3', '--text', '--muted',
  '--accent', '--accent-2', '--on-accent', '--income', '--expense', '--asset', '--liability',
] as const;
type ThemeVar = (typeof THEME_VARS)[number];
export type ThemeVars = Record<ThemeVar, string>;

export interface Palette {
  /** Stored in settings.palette; never change. */
  key: string;
  name: [string, string];
  /** undefined = Classic: the CSS defaults plus the chosen accent. */
  light?: ThemeVars;
  dark?: ThemeVars;
}

const vars = (v: string[]): ThemeVars => Object.fromEntries(THEME_VARS.map((k, i) => [k, v[i]])) as ThemeVars;

/**
 * Whole theme sets, each with a light and a dark version. Order of each list follows THEME_VARS:
 * bg, surface, surface-2, surface-3, text, muted, accent, accent-2, on-accent, income, expense, asset, liability.
 * Every text colour clears 4.5:1 on surface and surface-2 (checked by theme.test.ts).
 */
export const PALETTES: Palette[] = [
  { key: 'classic', name: ['คลาสสิก', 'Classic'] },
  {
    // coolors.co/f55851-f4f3f3-feb3ab-fdf2f1-bf6959-fdefee-fefefe
    key: 'coral',
    name: ['ปะการัง', 'Coral'],
    light: vars(['#fdf2f1', '#fefefe', '#fbe6e3', '#f6d4cf', '#3a1f1c', '#85574f', '#e4524b', '#feb3ab', '#2b0f0d', '#29764d', '#bd3830', '#2f6aab', '#9c5244']),
    dark: vars(['#1c1414', '#261b1a', '#332423', '#402e2c', '#fdf2f1', '#c9a8a3', '#f58a83', '#feb3ab', '#2b0f0d', '#8fd6a8', '#feb3ab', '#a9c8ec', '#e0a08f']),
  },
  {
    // coolors.co/eeceda-4e3c68-d14826-8f91fe-f9ebd3-f9eff7-6ac290
    key: 'berry',
    name: ['เบอร์รี่', 'Berry'],
    light: vars(['#f9eff7', '#fefafd', '#f6e3ee', '#eeceda', '#2a2040', '#65547f', '#4e3c68', '#8f91fe', '#f9ebd3', '#2b7450', '#b73c1e', '#4f51c9', '#885e12']),
    dark: vars(['#17121f', '#211a2c', '#2d2439', '#3a2f48', '#f9eff7', '#b9abc9', '#8f91fe', '#eeceda', '#15122a', '#6ac290', '#f08a6b', '#a9abff', '#f9d9a0']),
  },
  {
    // Charcoal ledger: blue income, red expense, coral accent.
    key: 'ledger',
    name: ['ชาร์โคล', 'Charcoal'],
    light: vars(['#f3f4f6', '#ffffff', '#ebecef', '#dcdee3', '#1f2126', '#5c5f68', '#c44534', '#f0705f', '#ffffff', '#1f62c4', '#c03a2a', '#6a4fc0', '#8a5a0c']),
    dark: vars(['#1d1e21', '#26282d', '#32343a', '#404249', '#f5f5f6', '#acaeb6', '#f0705f', '#f6a599', '#2a0b06', '#7fb0ff', '#fb8a7b', '#c0b0f5', '#e8c27f']),
  },
  {
    key: 'gold',
    name: ['ทองราตรี', 'Midnight Gold'],
    light: vars(['#faf6ec', '#fffdf8', '#f1e9d6', '#e6dabd', '#1e2635', '#625a48', '#a9781a', '#e2b33c', '#1a1408', '#27744a', '#b54032', '#35659f', '#8a6214']),
    dark: vars(['#0d1015', '#161b24', '#1e2635', '#283244', '#f4efe2', '#a7a9b0', '#e2b33c', '#fce38a', '#1a1408', '#86d9a9', '#f2a097', '#9fc4e6', '#fce38a']),
  },
  {
    key: 'ocean',
    name: ['มหาสมุทร', 'Ocean'],
    light: vars(['#f0f6f8', '#ffffff', '#e1edf1', '#cfe1e7', '#0f2a33', '#486570', '#0f7c8c', '#45b5c4', '#ffffff', '#1c774e', '#bd3939', '#2563c9', '#945c0d']),
    dark: vars(['#0d1a1e', '#13252b', '#1b323a', '#244049', '#e8f4f6', '#9ab8c0', '#6fd0dc', '#a7e3ea', '#062227', '#7fd6a4', '#f2a097', '#9fc4f0', '#e8c27f']),
  },
  {
    key: 'matcha',
    name: ['มัทฉะ', 'Matcha'],
    light: vars(['#f3f5ee', '#fdfefb', '#e6ebdc', '#d6dec8', '#1f2a1a', '#56654c', '#4a7c3a', '#8fb573', '#ffffff', '#3a7530', '#af4628', '#36659c', '#8b5f0e']),
    dark: vars(['#121610', '#1b2118', '#252d21', '#30392b', '#eef2e8', '#a9b59e', '#a8d18d', '#cfe6bd', '#142010', '#a8d18d', '#f0a58c', '#a5c3e6', '#e3c27f']),
  },
  {
    key: 'lavender',
    name: ['ลาเวนเดอร์', 'Lavender'],
    light: vars(['#f5f3fb', '#ffffff', '#ebe7f6', '#dcd5ef', '#221b3a', '#5f5878', '#6d4fd1', '#b8a6f2', '#ffffff', '#247552', '#ba364c', '#3d63c9', '#8e5d11']),
    dark: vars(['#141220', '#1d1a2c', '#28243b', '#342f4b', '#f1eefb', '#b2abc8', '#b9a8ef', '#d9cff8', '#1d1638', '#86d9a9', '#f2a0b0', '#a8bff0', '#e7c588']),
  },
];

export const findPalette = (key: string) => PALETTES.find((p) => p.key === key) ?? PALETTES[0];

const CLASSIC_BG = { dark: '#121212', light: '#f6f7f9' };
export const BOOT_KEY = 'me2-theme';

export function resolveDark(theme: Settings['theme']): boolean {
  if (theme === 'system') return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
  return theme === 'dark';
}

/** The inline variables for one mode: a theme set's full token list, or Classic's accent only. */
export function themeVars(paletteKey: string, accentKey: string, dark: boolean): Partial<ThemeVars> {
  const p = findPalette(paletteKey);
  const full = dark ? p.dark : p.light;
  if (full) return full;
  const a = findAccent(accentKey);
  return dark ? a.dark : a.light;
}

/** Applies theme set + mode + accent to <html>, and mirrors them for the flash-free boot script in index.html. */
export function applyTheme(theme: Settings['theme'], accentKey: string, paletteKey = 'classic') {
  const dark = resolveDark(theme);
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  const darkVars = themeVars(paletteKey, accentKey, true);
  const lightVars = themeVars(paletteKey, accentKey, false);
  const current = dark ? darkVars : lightVars;
  // Clear what a previous theme set left behind, then set this one.
  for (const k of THEME_VARS) root.style.removeProperty(k);
  for (const [k, v] of Object.entries(current)) root.style.setProperty(k, v);
  const bg = current['--bg'] ?? (dark ? CLASSIC_BG.dark : CLASSIC_BG.light);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
  try {
    localStorage.setItem(BOOT_KEY, JSON.stringify({ theme, dark: darkVars, light: lightVars }));
  } catch {
    // Storage blocked (private mode): the app still themes itself once settings load.
  }
}
