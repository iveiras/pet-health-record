import { registerSW } from 'virtual:pwa-register';

/** Service-worker registration with an "update available" prompt (registerType: 'prompt'). */
const state = $state({ needRefresh: false });
let updateSW: ((reload?: boolean) => Promise<void>) | null = null;

export const pwa = {
  get needRefresh() {
    return state.needRefresh;
  },
  dismiss() {
    state.needRefresh = false;
  },
  async update() {
    await updateSW?.(true);
  },
};

export function startPwa() {
  if (!('serviceWorker' in navigator)) return;
  updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      state.needRefresh = true;
    },
  });
}
