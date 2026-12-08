/**
 * Minimal hash router (#/path). Hash routes work on GitHub Pages and inside the
 * future APK without server configuration.
 */
export type Route =
  | { name: 'home' }
  | { name: 'pet'; id: string }
  | { name: 'reminders' }
  | { name: 'sittings' }
  | { name: 'settings' }
  | { name: 'import' };

export function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  switch (parts[0]) {
    case 'pet':
      return parts[1] ? { name: 'pet', id: decodeURIComponent(parts[1]) } : { name: 'home' };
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
  reminders: '#/reminders',
  sittings: '#/sittings',
  settings: '#/settings',
  import: '#/settings/import',
};

/** Bottom-bar tab that is active for a route (pet screens belong to Home). */
export const tabOf = (r: Route) => (r.name === 'import' ? 'settings' : r.name === 'pet' ? 'home' : r.name);

const state = $state<{ route: Route }>({ route: parse(typeof location === 'undefined' ? '' : location.hash) });

export const currentRoute = () => state.route;

export function startRouter() {
  const update = () => {
    state.route = parse(location.hash);
    window.scrollTo(0, 0);
  };
  window.addEventListener('hashchange', update);
  return () => window.removeEventListener('hashchange', update);
}

export const go = (to: string) => {
  location.hash = to;
};
