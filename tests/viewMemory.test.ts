import { beforeEach, describe, expect, it, vi } from 'vitest';

// Components unregister what they keep when they are destroyed; here the test does it.
const destroy: (() => void)[] = [];
vi.mock('svelte', async (original) => ({ ...(await original<typeof import('svelte')>()), onDestroy: (fn: () => void) => destroy.push(fn) }));
const { entering, keep, leaving, loadPlaces, recall } = await import('../src/lib/viewMemory');

const LIST = '#/reminders';
const FORM = '#/reminders/r1';
const leaveScreen = (y: number) => {
  leaving(y);
  destroy.splice(0).forEach((fn) => fn());
};

describe('view memory', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    loadPlaces();
    entering(LIST, false);
  });

  it('returns to a screen where it was left: scroll and view state', () => {
    let type: string | null = null;
    expect(recall('type', type)).toBeNull();
    keep('type', () => type);
    type = 'vaccine';
    leaveScreen(640);
    expect(entering(FORM, false)).toBe(0);
    expect(recall('type', null)).toBeNull();
    leaveScreen(120);
    expect(entering(LIST, true)).toBe(640);
    expect(recall<string | null>('type', null)).toBe('vaccine');
  });

  it('starts afresh when the screen is opened in any other way', () => {
    keep('type', () => 'vaccine');
    leaveScreen(640);
    entering(FORM, false);
    leaveScreen(0);
    expect(entering(LIST, false)).toBe(0);
    expect(recall<string | null>('type', null)).toBeNull();
    // ...and that also forgets it for a later way back.
    leaveScreen(0);
    entering(FORM, false);
    leaveScreen(0);
    expect(entering(LIST, true)).toBe(0);
  });

  it('survives the phone reloading the app', () => {
    keep('month', () => '2026-10');
    leaveScreen(300);
    loadPlaces();
    expect(entering(LIST, true)).toBe(300);
    expect(recall('month', '2026-12')).toBe('2026-10');
  });

  it('works without session storage', () => {
    vi.stubGlobal('sessionStorage', undefined);
    leaveScreen(200);
    expect(entering(LIST, true)).toBe(200);
    expect(() => loadPlaces()).not.toThrow();
  });
});
