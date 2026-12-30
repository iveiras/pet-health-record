/**
 * Where each screen was left, so that going back returns to the same place: how far it was scrolled
 * and its view state (filters, month of a calendar, open lists…). One entry per route (its hash).
 * The router calls `leaving` and `entering`; screens declare what to keep:
 *
 *   let month = $state(recall('month', thisMonth));
 *   keep('month', () => month);
 *
 * Opening a screen in any other way than going back starts afresh. Kept for the session only
 * (sessionStorage, so it also survives the phone reloading the app): never in the database nor exported.
 */
import { onDestroy } from 'svelte';

type Value = string | number | boolean | null;
type Place = { y: number; view: Record<string, Value> };

const STORE = 'view-memory';
let here = '';
let places = new Map<string, Place>();
const kept = new Map<string, () => Value>();

/** Loads what a previous page of this session stored (the phone reloaded the app). */
export function loadPlaces() {
  try {
    places = new Map(Object.entries(JSON.parse(sessionStorage.getItem(STORE) ?? '{}') as Record<string, Place>));
  } catch {
    places = new Map();
  }
}

/** Notes how the current screen is left: `y` is how far it is scrolled. */
export function leaving(y: number) {
  places.set(here, { y, view: Object.fromEntries([...kept].map(([key, get]) => [key, get()])) });
  try {
    sessionStorage.setItem(STORE, JSON.stringify(Object.fromEntries(places)));
  } catch {
    // Storage blocked or full: the memory still works until the page is reloaded.
  }
}

/** Moves to a screen. Going back keeps its place and returns how far to scroll; otherwise it starts afresh. */
export function entering(hash: string, returning: boolean): number {
  here = hash;
  if (!returning) places.delete(hash);
  return places.get(hash)?.y ?? 0;
}

/** Value the current screen had when it was left, or `fallback` when it starts afresh. */
export function recall<T extends Value>(key: string, fallback: T): T {
  const view = places.get(here)?.view;
  return view && key in view ? (view[key] as T) : fallback;
}

/** Declares a value to remember when the current screen is left. Call it while creating the component. */
export function keep(key: string, get: () => Value) {
  kept.set(key, get);
  onDestroy(() => {
    if (kept.get(key) === get) kept.delete(key);
  });
}
