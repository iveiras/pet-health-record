/**
 * Minimal hash router (#/path). Hash routes work on GitHub Pages and inside the
 * future APK without server configuration.
 */
export type Route =
  | { name: 'home' }
  | { name: 'pet'; id: string }
  | { name: 'petEdit'; id: string }
  | { name: 'petWeight'; id: string }
  | { name: 'weightForm'; id: string; weightId: string | null }
  | { name: 'weights' }
  | { name: 'petNew' }
  | { name: 'reminders' }
  | { name: 'sittings' }
  | { name: 'settings' }
  | { name: 'import' };

export function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  switch (parts[0]) {
    case 'pet': {
      if (!parts[1]) return { name: 'home' };
      const id = decodeURIComponent(parts[1]);
      if (parts[2] === 'edit') return { name: 'petEdit', id };
      if (parts[2] === 'weight') {
        if (parts[3] === 'new') return { name: 'weightForm', id, weightId: null };
        if (parts[3]) return { name: 'weightForm', id, weightId: decodeURIComponent(parts[3]) };
        return { name: 'petWeight', id };
      }
      return { name: 'pet', id };
    }
    case 'weights':
      return { name: 'weights' };
    case 'pets':
      return parts[1] === 'new' ? { name: 'petNew' } : { name: 'home' };
    case 'reminders':
      return { name: 'reminders' };
    case 'sittings':
      return { name: 'sittings' };
    case 'settings':
      return parts[1] === 'import' ? { name: 'import' } : { name: 'settings' };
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
  petNew: '#/pets/new',
  reminders: '#/reminders',
  sittings: '#/sittings',
  settings: '#/settings',
  import: '#/settings/import',
};

const HOME_ROUTES = new Set<Route['name']>(['home', 'pet', 'petEdit', 'petWeight', 'weightForm', 'weights', 'petNew']);

/** Bottom-bar tab that is active for a route (pet screens and weights belong to Home). */
export const tabOf = (r: Route) => (r.name === 'import' ? 'settings' : HOME_ROUTES.has(r.name) ? 'home' : r.name);

/** The pet a route belongs to (for its colour theme), if any. */
export const petOf = (r: Route) => ('id' in r ? r.id : undefined);

const state = $state<{ route: Route }>({ route: parse(typeof location === 'undefined' ? '' : location.hash) });

export const currentRoute = () => state.route;

let inAppNavigations = 0;

export function startRouter() {
  const update = () => {
    inAppNavigations++;
    state.route = parse(location.hash);
    window.scrollTo(0, 0);
  };
  window.addEventListener('hashchange', update);
  return () => window.removeEventListener('hashchange', update);
}

export const go = (to: string) => {
  location.hash = to;
};

/** Navigates without leaving the current screen in the history (e.g. after deleting). */
export const replaceTo = (to: string) => location.replace(to);

/**
 * Leaves a form like the phone's back button would, so the history does not pile up
 * forms. If the form was opened directly (no in-app history), replaces it with `fallback`.
 */
export const back = (fallback: string) => {
  if (inAppNavigations > 0) history.back();
  else location.replace(fallback);
};

