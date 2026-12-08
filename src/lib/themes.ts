/** Fixed colour palette per pet theme (see the specification, section 4). */
export type Palette = { bg: string; soft: string; accent: string };

export const APP_PALETTE: Palette = { bg: '#F7F5F0', soft: '#E3F0ED', accent: '#1F7A6B' };

export const THEMES: Record<string, Palette> = {
  cat1: { bg: '#FBE4DF', soft: '#F5C4BA', accent: '#9A3624' },
  cat2: { bg: '#E3EEFB', soft: '#BDD6F4', accent: '#204A8C' },
  cat3: { bg: '#EAE3F7', soft: '#D0C2EE', accent: '#52358F' },
  dog1: { bg: '#DDF0E6', soft: '#B7DEC9', accent: '#185A3D' },
  dog2: { bg: '#FCEFD0', soft: '#F6DB9B', accent: '#6F4700' },
};

export const palette = (theme: string | undefined) => (theme && THEMES[theme]) || APP_PALETTE;

/** CSS custom properties for a themed container. */
export const themeStyle = (theme: string | undefined) => {
  const p = palette(theme);
  return `--bg:${p.bg};--soft:${p.soft};--accent:${p.accent}`;
};
