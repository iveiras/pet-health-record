/** The current date and time as a slot (YYYY-MM-DDTHH:MM), updated every minute: doses become due while a screen is open. */
import { readable } from 'svelte/store';
import { nowSlot } from './schema';

export const clock = readable(nowSlot(), (set) => {
  const id = setInterval(() => set(nowSlot()), 60_000);
  return () => clearInterval(id);
});
