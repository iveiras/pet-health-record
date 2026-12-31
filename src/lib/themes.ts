/**
 * Colour tokens for light and dark mode (see the specification, sections 4 and 5.9).
 * This file is the single source of truth: `themeCss()` turns it into CSS custom
 * properties using `light-dark()`, so the browser picks the right value from the
 * `color-scheme` chosen in Settings (light, dark or follow the system).
 * A test checks WCAG contrast for every combination.
 */
export const MODES = ['light', 'dark'] as const;
export type Mode = (typeof MODES)[number];

export type AppTokens = {
  bg: string;
  surface: string;
  ink: string;
  muted: string;
  border: string;
  soft: string;
  accent: string;
  onAccent: string; // text on accent-coloured buttons
  danger: string;
  warning: string;
  segBg: string;
  segActive: string;
  navBg: string;
  bannerBg: string;
  bannerBorder: string;
  bannerLink: string;
  errorBg: string;
  errorBorder: string;
  warningBg: string;
  warningBorder: string;
  toastBg: string;
  toastInk: string;
  /** Translucent layer behind dialogs. */
  scrim: string;
};

export const APP: Record<Mode, AppTokens> = {
  light: {
    bg: '#F7F5F0',
    surface: '#FFFFFF',
    ink: '#1F2A27',
    muted: '#5A645F',
    border: '#E4E0D8',
    soft: '#E3F0ED',
    accent: '#1F7A6B',
    onAccent: '#FFFFFF',
    danger: '#B42318',
    warning: '#A04A07',
    segBg: '#ECE8DF',
    segActive: '#FFFFFF',
    navBg: '#FFFFFF',
    bannerBg: '#FDF0DD',
    bannerBorder: '#F1D6A8',
    bannerLink: '#7A4B00',
    errorBg: '#FDF1F0',
    errorBorder: '#F3C1BC',
    warningBg: '#FDF6EA',
    warningBorder: '#F1D6A8',
    toastBg: '#1F2A27',
    toastInk: '#FFFFFF',
    scrim: '#1F2A2799',
  },
  dark: {
    bg: '#121615',
    surface: '#1C2220',
    ink: '#E6EBE8',
    muted: '#A2ACA7',
    border: '#313937',
    soft: '#1E3832',
    accent: '#5FC4AF',
    onAccent: '#0E1F1B',
    danger: '#F28B82',
    warning: '#F2B05E',
    segBg: '#262D2A',
    segActive: '#3A4440',
    navBg: '#1C2220',
    bannerBg: '#33270F',
    bannerBorder: '#5C4518',
    bannerLink: '#F2C46B',
    errorBg: '#3A1D1B',
    errorBorder: '#6B302B',
    warningBg: '#33270F',
    warningBorder: '#5C4518',
    toastBg: '#E6EBE8',
    toastInk: '#121615',
    scrim: '#000000AA',
  },
};

/**
 * Diet variants in the calendar: a background and its text per slot (a pet's variants take them in
 * creation order). Each cell also shows the variant's short label, so colour is never the only cue.
 */
export type VariantColour = { bg: string; ink: string };
export const VARIANT_COLOURS: Record<Mode, VariantColour[]> = {
  light: [
    { bg: '#CFE0FA', ink: '#173A6B' }, // blue
    { bg: '#FAD9BF', ink: '#6B3510' }, // orange
    { bg: '#CDEBD3', ink: '#1B4D2A' }, // green
    { bg: '#E2D4F5', ink: '#432A6E' }, // purple
    { bg: '#F3E39C', ink: '#574400' }, // yellow
    { bg: '#F7D0DF', ink: '#6E1F42' }, // pink
    { bg: '#C4E8E6', ink: '#164E4B' }, // teal
    { bg: '#E3DACD', ink: '#4A3B28' }, // sand
  ],
  dark: [
    { bg: '#25406A', ink: '#DCE8FF' },
    { bg: '#663A17', ink: '#FFE3CF' },
    { bg: '#245433', ink: '#D6F3DD' },
    { bg: '#48336E', ink: '#ECE0FF' },
    { bg: '#574A10', ink: '#FAF0C0' },
    { bg: '#66274A', ink: '#FFDCEA' },
    { bg: '#1C504D', ink: '#D0F4F1' },
    { bg: '#504332', ink: '#F1E8DB' },
  ],
};

/**
 * Lumps and wounds by status: what needs attention, what is being watched, what is known to be harmless
 * and what is over. Every use also shows the status in words, so colour is never the only cue.
 */
export const MARK_COLOURS = {
  light: { alert: '#B42318', watch: '#B45309', calm: '#1B6E4A', done: '#5A645F', ink: '#FFFFFF' },
  dark: { alert: '#F28B82', watch: '#F2B05E', calm: '#7FD1A5', done: '#A2ACA7', ink: '#121615' },
} satisfies Record<Mode, Record<string, string>>;

/**
 * Diagonal bands of the same area, one per colour, from the top left corner: two halves, three
 * thirds… The half pixel on each side of an edge keeps it smooth.
 */
export function diagonalBands(colours: string[]): string {
  // Share of the corner-to-corner axis that leaves a share `f` of the area behind it.
  const at = (f: number) => 100 * (f <= 0.5 ? Math.sqrt(f / 2) : 1 - Math.sqrt((1 - f) / 2));
  const edge = (i: number, px: number) => `calc(${at(i / colours.length).toFixed(1)}% ${px < 0 ? '-' : '+'} 0.5px)`;
  const stops = colours.map((c, i) => [c, i ? edge(i, 1) : '0%', i < colours.length - 1 ? edge(i + 1, -1) : '100%'].join(' '));
  return `linear-gradient(to bottom right, ${stops.join(', ')})`;
}

/** Per-pet palette (chosen per pet, not tied to species): page background, avatar background and accent. */
export type PetPalette = { bg: string; soft: string; accent: string };

export const PET_THEMES: Record<string, Record<Mode, PetPalette>> = {
  cat1: { light: { bg: '#FBE4DF', soft: '#F5C4BA', accent: '#9A3624' }, dark: { bg: '#2A1D1A', soft: '#5A2E25', accent: '#F4A592' } },
  cat2: { light: { bg: '#E3EEFB', soft: '#BDD6F4', accent: '#204A8C' }, dark: { bg: '#171F2B', soft: '#26406A', accent: '#A3C4F3' } },
  cat3: { light: { bg: '#EAE3F7', soft: '#D0C2EE', accent: '#52358F' }, dark: { bg: '#201B2A', soft: '#3D3063', accent: '#C6B6F2' } },
  dog1: { light: { bg: '#DDF0E6', soft: '#B7DEC9', accent: '#185A3D' }, dark: { bg: '#15221C', soft: '#24493A', accent: '#8FD3B0' } },
  dog2: { light: { bg: '#FCEFD0', soft: '#F6DB9B', accent: '#6F4700' }, dark: { bg: '#29220F', soft: '#5A4614', accent: '#F2CC74' } },
  teal: { light: { bg: '#DDF1F1', soft: '#B3DEDF', accent: '#1D5B5E' }, dark: { bg: '#132324', soft: '#21494B', accent: '#86D2D3' } },
  rose: { light: { bg: '#FBE3EC', soft: '#F3BFD2', accent: '#8E2A52' }, dark: { bg: '#2A1A21', soft: '#55283B', accent: '#F2A6C3' } },
  slate: { light: { bg: '#E6E9EE', soft: '#C7CED9', accent: '#38465A' }, dark: { bg: '#1B1F26', soft: '#36404F', accent: '#B5C3D8' } },
};

/**
 * Order in which palettes are offered and assigned to new pets. The first five ids keep
 * their original names (stored in existing data) but are not tied to a species.
 */
export const PALETTE_ORDER = ['cat1', 'cat2', 'cat3', 'dog1', 'dog2', 'teal', 'rose', 'slate'] as const;
export type PaletteId = (typeof PALETTE_ORDER)[number];

/** First palette not used by the given pets; cycles when all are taken. */
export function nextPalette(usedThemes: string[]): PaletteId {
  return PALETTE_ORDER.find((p) => !usedThemes.includes(p)) ?? PALETTE_ORDER[usedThemes.length % PALETTE_ORDER.length];
}

/** `a` laid over `b` at `share` opacity (#RRGGBB in, #RRGGBB out). */
export function mixHex(a: string, b: string, share: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return '#' + [1, 3, 5].map((i) => Math.round(ch(a, i) * share + ch(b, i) * (1 - share)).toString(16).padStart(2, '0').toUpperCase()).join('');
}

/** Background of what is due today: a light tint of the accent (the app's or the pet's) over the surface. */
export const todayBg = (accent: string, surface: string) => mixHex(accent, surface, 0.09);

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
const pair = (l: string, d: string) => `light-dark(${l}, ${d})`;

/**
 * CSS for the app tokens (on :root) and one rule per pet theme ([data-pet-theme]).
 * Browsers without `light-dark()` (Chrome < 123, Safari < 17.5) get the light palette.
 */
export function themeCss(supportsLightDark = true): string {
  const v = supportsLightDark ? pair : (l: string) => l;
  const today = (accent: Record<Mode, string>) => `--today-bg:${v(todayBg(accent.light, APP.light.surface), todayBg(accent.dark, APP.dark.surface))};`;
  const app =
    (Object.keys(APP.light) as (keyof AppTokens)[]).map((k) => `--${kebab(k)}:${v(APP.light[k], APP.dark[k])};`).join('') +
    today({ light: APP.light.accent, dark: APP.dark.accent }) +
    VARIANT_COLOURS.light.map((c, i) => `--variant-${i}-bg:${v(c.bg, VARIANT_COLOURS.dark[i].bg)};--variant-${i}-ink:${v(c.ink, VARIANT_COLOURS.dark[i].ink)};`).join('') +
    (Object.keys(MARK_COLOURS.light) as (keyof typeof MARK_COLOURS.light)[]).map((k) => `--mark-${k}:${v(MARK_COLOURS.light[k], MARK_COLOURS.dark[k])};`).join('');
  const pets = Object.entries(PET_THEMES)
    .map(
      ([name, p]) =>
        `[data-pet-theme='${name}']{` +
        (Object.keys(p.light) as (keyof PetPalette)[]).map((k) => `--${k}:${v(p.light[k], p.dark[k])};`).join('') +
        today({ light: p.light.accent, dark: p.dark.accent }) +
        '}',
    )
    .join('');
  return `:root{${app}}${pets}`;
}

/** Background colour for the browser/status bar (`<meta name="theme-color">`). */
export const barColor = (mode: Mode, theme?: string) => (theme && PET_THEMES[theme] ? PET_THEMES[theme][mode].bg : APP[mode].bg);
