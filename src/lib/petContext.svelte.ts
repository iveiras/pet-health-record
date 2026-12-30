/**
 * The pet "in context": the one whose screens you are on or, in reminders and sittings,
 * the one they are filtered by. Shown on the centre button of the bottom bar.
 * Per session only: it is never stored nor exported.
 */
import type { Route } from './router.svelte';

const state = $state<{ petId: string | null }>({ petId: null });

export const contextPet = () => state.petId;
export const setContextPet = (id: string | null) => {
  state.petId = id;
};

/**
 * Visiting a pet sets the context; the Overview clears it (as does "Remove filter" in the picker);
 * every other screen keeps it, so the first tab stays that pet's profile.
 */
export function followRoute(r: Route) {
  switch (r.name) {
    case 'pet':
    case 'petEdit':
    case 'petWeight':
    case 'weightForm':
    case 'history':
    case 'historyForm':
    case 'summary':
    case 'diet':
    case 'variantForm':
    case 'supplementForm':
      state.petId = r.id;
      break;
    case 'home':
      state.petId = null;
      break;
  }
}
