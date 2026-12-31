import { describe, expect, it } from 'vitest';
import { APP, diagonalBands, MARK_COLOURS, MODES, nextPalette, PALETTE_ORDER, PET_THEMES, themeCss, todayBg, VARIANT_COLOURS, type AppTokens } from '../src/lib/themes';
import { VARIANT_COLOURS as SLOTS } from '../src/lib/schema';
import { PREDEFINED_PETS } from '../src/lib/schema';

/** WCAG 2.x contrast ratio between two #RRGGBB colours. */
function contrast(a: string, b: string) {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

const TEXT = 4.5; // normal text
const GRAPHIC = 3; // icons and silhouettes

/** [foreground, background, minimum] pairs that appear on screen. */
const PAIRS: [keyof AppTokens, keyof AppTokens, number][] = [
  ['ink', 'bg', TEXT], ['ink', 'surface', TEXT], ['muted', 'bg', TEXT], ['muted', 'surface', TEXT],
  ['accent', 'bg', TEXT], ['accent', 'surface', TEXT], ['accent', 'navBg', TEXT], ['muted', 'navBg', TEXT],
  ['onAccent', 'accent', TEXT], ['ink', 'segActive', TEXT], ['muted', 'segBg', TEXT],
  ['danger', 'surface', TEXT], ['danger', 'errorBg', TEXT], ['ink', 'errorBg', TEXT],
  ['warning', 'surface', TEXT], ['warning', 'warningBg', TEXT], ['ink', 'warningBg', TEXT],
  ['ink', 'bannerBg', TEXT], ['bannerLink', 'bannerBg', TEXT], ['toastInk', 'toastBg', TEXT],
  ['muted', 'errorBg', TEXT], // overdue reminders
];
/** Text on what is due today (a tint of the accent over the surface). */
const TODAY: (keyof AppTokens)[] = ['ink', 'muted', 'accent'];

describe('colour contrast (WCAG AA)', () => {
  for (const mode of MODES) {
    const app = APP[mode];
    it(`app palette, ${mode}`, () => {
      for (const [fg, bg, min] of PAIRS) expect(contrast(app[fg], app[bg]), `${mode}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(min);
      for (const fg of TODAY) expect(contrast(app[fg], todayBg(app.accent, app.surface)), `${mode}: ${fg} on today`).toBeGreaterThanOrEqual(TEXT);
    });
    for (const [name, themes] of Object.entries(PET_THEMES)) {
      it(`pet theme ${name}, ${mode}`, () => {
        // A pet screen is the app palette with the pet's bg, soft and accent on top.
        const t = { ...app, ...themes[mode] };
        for (const [fg, bg, min] of PAIRS) expect(contrast(t[fg], t[bg]), `${name} ${mode}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(min);
        expect(contrast(t.accent, t.soft), `${name} ${mode}: silhouette on avatar`).toBeGreaterThanOrEqual(GRAPHIC);
        for (const fg of TODAY) expect(contrast(t[fg], todayBg(t.accent, t.surface)), `${name} ${mode}: ${fg} on today`).toBeGreaterThanOrEqual(TEXT);
      });
    }
  }
});

describe('diet variant colours', () => {
  it('have a slot for each colour the calendar assigns, in both modes', () => {
    for (const mode of MODES) expect(VARIANT_COLOURS[mode]).toHaveLength(SLOTS);
  });
  for (const mode of MODES)
    it(`keep their label readable and stand out from the card, ${mode}`, () => {
      for (const [i, c] of VARIANT_COLOURS[mode].entries()) {
        expect(contrast(c.ink, c.bg), `${mode} ${i}: label`).toBeGreaterThanOrEqual(TEXT);
        expect(contrast(c.bg, APP[mode].surface), `${mode} ${i}: against the card`).toBeGreaterThanOrEqual(1.2);
      }
    });
});

describe('status colours of lumps and wounds', () => {
  for (const mode of MODES)
    it(`stand out from every silhouette and keep their number readable, ${mode}`, () => {
      const { ink, ...tones } = MARK_COLOURS[mode];
      for (const [name, c] of Object.entries(tones)) {
        expect(contrast(ink, c), `${mode} ${name}: number`).toBeGreaterThanOrEqual(TEXT);
        expect(contrast(c, APP[mode].surface), `${mode} ${name}: text on a card`).toBeGreaterThanOrEqual(TEXT);
      }
    });
});

describe('days with different meals in the diet calendar', () => {
  it('are split along the diagonal, one band of the same area per meal', () => {
    expect(diagonalBands(['a', 'b'])).toBe('linear-gradient(to bottom right, a 0% calc(50.0% - 0.5px), b calc(50.0% + 0.5px) 100%)');
    expect(diagonalBands(['a', 'b', 'c'])).toBe(
      'linear-gradient(to bottom right, a 0% calc(40.8% - 0.5px), b calc(40.8% + 0.5px) calc(59.2% - 0.5px), c calc(59.2% + 0.5px) 100%)',
    );
  });
  for (const mode of MODES)
    it(`keep the text readable on every band, ${mode}`, () => {
      for (const ink of VARIANT_COLOURS[mode].map((c) => c.ink))
        for (const bg of [...VARIANT_COLOURS[mode].map((c) => c.bg), APP[mode].surface]) expect(contrast(ink, bg), `${ink} on ${bg}`).toBeGreaterThanOrEqual(TEXT);
    });
});

describe('theme definitions', () => {
  it('cover every predefined pet and every offered palette', () => {
    for (const p of PREDEFINED_PETS) expect(PET_THEMES).toHaveProperty(p.theme);
    expect(Object.keys(PET_THEMES).sort()).toEqual([...PALETTE_ORDER].sort());
  });
  it('give new pets an unused palette first', () => {
    expect(nextPalette(['cat1', 'cat2', 'cat3', 'dog1', 'dog2'])).toBe('teal');
    expect(nextPalette([])).toBe('cat1');
    expect(PALETTE_ORDER).toContain(nextPalette([...PALETTE_ORDER]));
  });
  it('produce CSS with light-dark() for every token', () => {
    const css = themeCss();
    expect(css).toContain('--on-accent:light-dark(#FFFFFF, #0E1F1B)');
    expect(css).toContain("[data-pet-theme='dog2']{--bg:light-dark(#FCEFD0, #29220F)");
    expect(css).toMatch(/:root\{[^}]*--today-bg:light-dark\(#[0-9A-F]{6}, #[0-9A-F]{6}\)/);
    expect(css).toContain('--variant-0-bg:light-dark(#CFE0FA, #25406A)');
    expect(css).toContain('--variant-7-ink:');
  });
});
