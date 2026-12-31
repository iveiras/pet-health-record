/**
 * Minimal hash router (#/path). Hash routes work on GitHub Pages and inside the
 * future APK without server configuration.
 */
import { LOG_TYPES, type LogType, type MarkKind } from './schema';
import { entering, leaving, loadPlaces } from './viewMemory';

export type Route =
  | { name: 'home' }
  | { name: 'pet'; id: string }
  | { name: 'petEdit'; id: string }
  | { name: 'petWeight'; id: string }
  | { name: 'weightForm'; id: string; weightId: string | null }
  /** `from`: coming from a single weight, with its pet, date and weight already typed. */
  | { name: 'weights'; from: { petId: string; date: string; kg: string } | null }
  | { name: 'petNew' }
  | { name: 'history'; id: string }
  | { name: 'historyForm'; id: string; entryId: string | null }
  | { name: 'summary'; id: string }
  | { name: 'health'; id: string }
  | { name: 'log'; id: string; logId: string }
  | { name: 'logForm'; id: string; logId: string | null }
  /** Of a log, or (logId null) of the log of its type that is open, or a new one. */
  | { name: 'eventForm'; id: string; logId: string | null; eventId: string | null; type: LogType | null }
  | { name: 'mark'; id: string; markId: string }
  | { name: 'markForm'; id: string; markId: string | null; kind: MarkKind }
  | { name: 'noteForm'; id: string; markId: string; noteId: string | null }
  | { name: 'diet'; id: string; view: 'diet' | 'calendar' }
  /** `from`: a new variant that starts as a copy of that one (e.g. another flavour). */
  | { name: 'variantForm'; id: string; variantId: string | null; from: string | null }
  | { name: 'supplementForm'; id: string; supplementId: string | null }
  | { name: 'reminders'; view: 'list' | 'calendar' }
  /** `type`: opened to create a reminder of that type (e.g. a treatment, from the history). */
  | { name: 'reminderNew'; type: 'treatment' | null }
  | { name: 'reminderEdit'; reminderId: string }
  /** `skip`: opened to skip this one (the list's "Skip"), not to mark it as done. */
  | { name: 'reminderDone'; reminderId: string; skip: boolean }
  | { name: 'sittings' }
  | { name: 'settings' }
  | { name: 'import' }
  | { name: 'driveTest' };

export function parse(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  switch (parts[0]) {
    case 'pet': {
      if (!parts[1]) return { name: 'home' };
      const id = decodeURIComponent(parts[1]);
      if (parts[2] === 'edit') return { name: 'petEdit', id };
      if (parts[2] === 'history') {
        if (parts[3] === 'new') return { name: 'historyForm', id, entryId: null };
        if (parts[3]) return { name: 'historyForm', id, entryId: decodeURIComponent(parts[3]) };
        return { name: 'history', id };
      }
      if (parts[2] === 'summary') return { name: 'summary', id };
      if (parts[2] === 'health') {
        const q = new URLSearchParams(query);
        const item = parts[4] === undefined ? null : decodeURIComponent(parts[4]);
        const sub = parts[6] === undefined || parts[6] === 'new' ? null : decodeURIComponent(parts[6]);
        if (parts[3] === 'event') {
          const type = q.get('type') as LogType;
          return { name: 'eventForm', id, logId: null, eventId: null, type: LOG_TYPES.includes(type) ? type : null };
        }
        if (parts[3] === 'log' && item) {
          if (item === 'new') return { name: 'logForm', id, logId: null };
          if (parts[5] === 'edit') return { name: 'logForm', id, logId: item };
          if (parts[5] === 'event') return { name: 'eventForm', id, logId: item, eventId: sub, type: null };
          return { name: 'log', id, logId: item };
        }
        if (parts[3] === 'mark' && item) {
          if (item === 'new') return { name: 'markForm', id, markId: null, kind: q.get('kind') === 'wound' ? 'wound' : 'lump' };
          if (parts[5] === 'edit') return { name: 'markForm', id, markId: item, kind: 'lump' };
          if (parts[5] === 'note') return { name: 'noteForm', id, markId: item, noteId: sub };
          return { name: 'mark', id, markId: item };
        }
        return { name: 'health', id };
      }
      if (parts[2] === 'diet') {
        if (parts[3] === 'calendar') return { name: 'diet', id, view: 'calendar' };
        if (parts[3] === 'variant') {
          if (parts[4] === 'new') return { name: 'variantForm', id, variantId: null, from: new URLSearchParams(query).get('from') };
          if (parts[4]) return { name: 'variantForm', id, variantId: decodeURIComponent(parts[4]), from: null };
        }
        if (parts[3] === 'supplement') {
          if (parts[4] === 'new') return { name: 'supplementForm', id, supplementId: null };
          if (parts[4]) return { name: 'supplementForm', id, supplementId: decodeURIComponent(parts[4]) };
        }
        return { name: 'diet', id, view: 'diet' };
      }
      if (parts[2] === 'weight') {
        if (parts[3] === 'new') return { name: 'weightForm', id, weightId: null };
        if (parts[3]) return { name: 'weightForm', id, weightId: decodeURIComponent(parts[3]) };
        return { name: 'petWeight', id };
      }
      return { name: 'pet', id };
    }
    case 'weights': {
      const q = new URLSearchParams(query);
      const petId = q.get('pet');
      const date = q.get('date');
      return { name: 'weights', from: petId && date ? { petId, date, kg: q.get('kg') ?? '' } : null };
    }
    case 'pets':
      return parts[1] === 'new' ? { name: 'petNew' } : { name: 'home' };
    case 'reminders': {
      if (!parts[1]) return { name: 'reminders', view: 'list' };
      if (parts[1] === 'calendar') return { name: 'reminders', view: 'calendar' };
      if (parts[1] === 'new') return { name: 'reminderNew', type: new URLSearchParams(query).get('type') === 'treatment' ? 'treatment' : null };
      const reminderId = decodeURIComponent(parts[1]);
      if (parts[2] === 'done') return { name: 'reminderDone', reminderId, skip: new URLSearchParams(query).has('skip') };
      return { name: 'reminderEdit', reminderId };
    }
    case 'sittings':
      return { name: 'sittings' };
    case 'settings':
      return parts[1] === 'import' ? { name: 'import' } : parts[1] === 'drive-test' ? { name: 'driveTest' } : { name: 'settings' };
    default:
      return { name: 'home' };
  }
}

export const href = {
  home: '#/',
  pet: (id: string) => `#/pet/${encodeURIComponent(id)}`,
  petEdit: (id: string) => `#/pet/${encodeURIComponent(id)}/edit`,
  petWeight: (id: string) => `#/pet/${encodeURIComponent(id)}/weight`,
  weightNew: (id: string) => `#/pet/${encodeURIComponent(id)}/weight/new`,
  weightEdit: (id: string, weightId: string) => `#/pet/${encodeURIComponent(id)}/weight/${encodeURIComponent(weightId)}`,
  weights: '#/weights',
  /** The multi-pet weights form, carrying what was typed in a single weight. */
  weightsFrom: (petId: string, date: string, kg: string) => `#/weights?${new URLSearchParams({ pet: petId, date, kg })}`,
  petNew: '#/pets/new',
  history: (id: string) => `#/pet/${encodeURIComponent(id)}/history`,
  historyNew: (id: string) => `#/pet/${encodeURIComponent(id)}/history/new`,
  historyEdit: (id: string, entryId: string) => `#/pet/${encodeURIComponent(id)}/history/${encodeURIComponent(entryId)}`,
  summary: (id: string) => `#/pet/${encodeURIComponent(id)}/summary`,
  health: (id: string) => `#/pet/${encodeURIComponent(id)}/health`,
  logNew: (id: string) => `#/pet/${encodeURIComponent(id)}/health/log/new`,
  log: (id: string, logId: string) => `#/pet/${encodeURIComponent(id)}/health/log/${encodeURIComponent(logId)}`,
  logEdit: (id: string, logId: string) => `#/pet/${encodeURIComponent(id)}/health/log/${encodeURIComponent(logId)}/edit`,
  /** A new event of a log, or of whatever log fits its type. */
  eventNew: (id: string, logId: string | null, type?: LogType) =>
    `#/pet/${encodeURIComponent(id)}/health/${logId ? `log/${encodeURIComponent(logId)}/` : ''}event/new${type ? `?type=${type}` : ''}`,
  eventEdit: (id: string, logId: string, eventId: string) => `#/pet/${encodeURIComponent(id)}/health/log/${encodeURIComponent(logId)}/event/${encodeURIComponent(eventId)}`,
  markNew: (id: string, kind: MarkKind) => `#/pet/${encodeURIComponent(id)}/health/mark/new?kind=${kind}`,
  mark: (id: string, markId: string) => `#/pet/${encodeURIComponent(id)}/health/mark/${encodeURIComponent(markId)}`,
  markEdit: (id: string, markId: string) => `#/pet/${encodeURIComponent(id)}/health/mark/${encodeURIComponent(markId)}/edit`,
  noteNew: (id: string, markId: string) => `#/pet/${encodeURIComponent(id)}/health/mark/${encodeURIComponent(markId)}/note/new`,
  noteEdit: (id: string, markId: string, noteId: string) => `#/pet/${encodeURIComponent(id)}/health/mark/${encodeURIComponent(markId)}/note/${encodeURIComponent(noteId)}`,
  diet: (id: string) => `#/pet/${encodeURIComponent(id)}/diet`,
  dietCalendar: (id: string) => `#/pet/${encodeURIComponent(id)}/diet/calendar`,
  variantNew: (id: string, from?: string) => `#/pet/${encodeURIComponent(id)}/diet/variant/new${from ? `?from=${encodeURIComponent(from)}` : ''}`,
  variantEdit: (id: string, variantId: string) => `#/pet/${encodeURIComponent(id)}/diet/variant/${encodeURIComponent(variantId)}`,
  supplementNew: (id: string) => `#/pet/${encodeURIComponent(id)}/diet/supplement/new`,
  supplementEdit: (id: string, supplementId: string) => `#/pet/${encodeURIComponent(id)}/diet/supplement/${encodeURIComponent(supplementId)}`,
  reminders: '#/reminders',
  remindersCalendar: '#/reminders/calendar',
  reminderNew: '#/reminders/new',
  reminderNewTreatment: '#/reminders/new?type=treatment',
  reminderEdit: (id: string) => `#/reminders/${encodeURIComponent(id)}`,
  reminderDone: (id: string) => `#/reminders/${encodeURIComponent(id)}/done`,
  reminderSkip: (id: string) => `#/reminders/${encodeURIComponent(id)}/done?skip`,
  sittings: '#/sittings',
  settings: '#/settings',
  import: '#/settings/import',
  driveTest: '#/settings/drive-test',
};

export type Tab = 'home' | 'reminders' | 'pet' | 'sittings' | 'settings';

/**
 * Bottom-bar tab that is active for a route: a pet's screens light up the centre pet button and the
 * first tab, which is that pet's profile ("Ficha") while a pet is in context and the Overview otherwise.
 */
export function tabOf(r: Route): Tab {
  switch (r.name) {
    case 'pet':
    case 'petEdit':
    case 'petWeight':
    case 'weightForm':
    case 'history':
    case 'historyForm':
    case 'summary':
    case 'health':
    case 'log':
    case 'logForm':
    case 'eventForm':
    case 'mark':
    case 'markForm':
    case 'noteForm':
    case 'diet':
    case 'variantForm':
    case 'supplementForm':
      return 'pet';
    case 'reminders':
    case 'sittings':
    case 'settings':
      return r.name;
    case 'reminderNew':
    case 'reminderEdit':
    case 'reminderDone':
      return 'reminders';
    case 'import':
    case 'driveTest':
      return 'settings';
    default:
      return 'home'; // home, the global weights form, new pet
  }
}

/**
 * What the centre pet button does on each screen:
 * - switch: change pet and stay in the same section (a pet's own screens);
 * - filter: show only one pet's items (reminders, sittings);
 * - open: open the chosen pet's profile (overview, settings);
 * - disabled: forms and flows, so unsaved changes are never lost.
 * Except on forms, the picker can also remove the pet in context ("Remove filter"): from a pet's
 * screens that goes back to the Overview.
 */
export type PickerMode = 'switch' | 'filter' | 'open' | 'disabled';

export function pickerModeOf(r: Route): PickerMode {
  switch (r.name) {
    case 'pet':
    case 'petWeight':
    case 'history':
    case 'summary':
    case 'health':
    case 'log':
    case 'mark':
    case 'diet':
      return 'switch';
    case 'reminders':
    case 'sittings':
      return 'filter';
    case 'home':
    case 'settings':
      return 'open';
    default:
      return 'disabled';
  }
}

/** The same section of another pet (used when switching pets from the centre button). */
export const sameSection = (r: Route, id: string) =>
  r.name === 'petWeight'
    ? href.petWeight(id)
    : r.name === 'history'
      ? href.history(id)
      : r.name === 'summary'
        ? href.summary(id)
        : r.name === 'health' || r.name === 'log' || r.name === 'mark'
        ? href.health(id)
        : r.name === 'diet'
          ? r.view === 'calendar'
            ? href.dietCalendar(id)
            : href.diet(id)
          : href.pet(id);

/** The pet a route belongs to (for its colour theme), if any. */
export const petOf = (r: Route) => ('id' in r ? r.id : undefined);

const state = $state<{ route: Route }>({ route: parse(typeof location === 'undefined' ? '' : location.hash) });

export const currentRoute = () => state.route;

let inAppNavigations = 0;

/* ─── Going back to where each screen was left (see viewMemory.ts) ─── */

const hashNow = () => location.hash || '#/';
let shown = '';
/** Set by the app's own "back" links, which open the parent as a new history entry. */
let returning = false;
/** Scroll position still being restored (the screen may be loading), and how to stop. */
let pending: { y: number; stop: () => void } | null = null;

/**
 * History entries are marked when first shown, so a marked one means going back (or forward) to it
 * with the phone's button or gesture, or the app being reloaded on it.
 */
const seen = () => !!history.state?.seen;
const markSeen = () => history.replaceState({ ...history.state, seen: true }, '');

if (typeof window !== 'undefined') {
  // Before any screen is created, so that they can recall their view state after a reload.
  shown = hashNow();
  loadPlaces();
  entering(shown, seen());
}

/** The next navigation, to `to`, is a way back: open it where it was left. */
export const goingBack = (to: string) => {
  returning = to !== hashNow();
};

/** Scrolls to `y` as soon as the screen is tall enough, and holds it while its data finishes loading. */
function restoreScroll(y: number) {
  pending?.stop();
  window.scrollTo(0, y);
  if (!y) return;
  const HOLD = 300; // ms without changes in height once it is there
  const LIMIT = 3000;
  const touch = ['pointerdown', 'touchstart', 'wheel', 'keydown'] as const;
  const start = performance.now();
  let height = -1;
  let steadySince = start;
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    for (const e of touch) window.removeEventListener(e, stop, true);
    pending = null;
  };
  const step = (at: number) => {
    window.scrollTo(0, y);
    const h = document.documentElement.scrollHeight;
    if (h !== height || Math.abs(window.scrollY - y) > 1) {
      height = h;
      steadySince = at;
    }
    if (at - steadySince > HOLD || at - start > LIMIT) stop();
    else frame = requestAnimationFrame(step);
  };
  pending = { y, stop };
  for (const e of touch) window.addEventListener(e, stop, { capture: true, passive: true });
  frame = requestAnimationFrame(step);
}

export function startRouter() {
  const save = () => leaving(pending?.y ?? window.scrollY);
  const update = () => {
    inAppNavigations++;
    const to = hashNow();
    if (to === shown) return;
    save();
    const y = entering(to, returning || seen());
    returning = false;
    shown = to;
    markSeen();
    state.route = parse(location.hash);
    restoreScroll(y);
  };
  // The phone may drop the app while it is in the background and reload it later.
  const onHide = () => document.visibilityState === 'hidden' && save();
  history.scrollRestoration = 'manual';
  window.addEventListener('hashchange', update);
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', onHide);
  restoreScroll(entering(shown, seen()));
  markSeen();
  return () => {
    window.removeEventListener('hashchange', update);
    window.removeEventListener('pagehide', save);
    document.removeEventListener('visibilitychange', onHide);
  };
}

export const go = (to: string) => {
  location.hash = to;
};

/** Navigates without leaving the current screen in the history (e.g. after deleting). */
export const replaceTo = (to: string) => location.replace(to);

/**
 * Switches to another pet's screen in place: no history entry per pet visited, and the
 * screen's own "back" goes up to the parent screen instead of to the previous pet.
 */
export const switchTo = (to: string) => {
  inAppNavigations = -1; // the hashchange below brings it back to 0
  location.replace(to);
};

/**
 * Leaves a form like the phone's back button would, so the history does not pile up
 * forms. If the form was opened directly (no in-app history), replaces it with `fallback`.
 */
export const back = (fallback: string) => {
  if (inAppNavigations > 0) history.back();
  else {
    goingBack(fallback);
    location.replace(fallback);
  }
};

