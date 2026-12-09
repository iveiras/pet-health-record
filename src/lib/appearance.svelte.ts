/**
 * Light / dark / system appearance.
 * The preference lives in `meta` (source of truth) and is mirrored in localStorage so
 * the inline script in index.html can apply it before the first paint (no flash).
 * Colours switch through CSS `color-scheme` + `light-dark()` (see themes.ts).
 */
import { DEFAULT_APPEARANCE, readAppearance, saveAppearance, type Appearance } from './schema';
import { barColor, themeCss, type Mode } from './themes';

const MIRROR_KEY = 'appearance';
const media = typeof matchMedia === 'undefined' ? null : matchMedia('(prefers-color-scheme: dark)');

const state = $state<{ appearance: Appearance; systemDark: boolean }>({
  appearance: DEFAULT_APPEARANCE,
  systemDark: media?.matches ?? false,
});

export const appearance = () => state.appearance;
/** The mode actually shown, resolving "system". */
export const resolvedMode = (): Mode => (state.appearance === 'system' ? (state.systemDark ? 'dark' : 'light') : state.appearance);

/** Injects the colour tokens once, before the app is mounted. */
export function installTheme() {
  const supported = typeof CSS !== 'undefined' && CSS.supports('color', 'light-dark(#000, #fff)');
  const style = document.createElement('style');
  style.id = 'theme-tokens';
  style.textContent = themeCss(supported);
  document.head.append(style);
  media?.addEventListener('change', (e) => (state.systemDark = e.matches));
}

export async function loadAppearance() {
  apply(await readAppearance());
}

export async function setAppearance(a: Appearance) {
  apply(a);
  await saveAppearance(a);
}

function apply(a: Appearance) {
  state.appearance = a;
  document.documentElement.dataset.appearance = a;
  try {
    localStorage.setItem(MIRROR_KEY, a);
  } catch {
    // Private mode or storage disabled: the preference still applies from IndexedDB.
  }
}

/** Keeps the browser/status bar colour in step with the screen. */
export function updateBarColor(theme?: string) {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', barColor(resolvedMode(), theme));
}
