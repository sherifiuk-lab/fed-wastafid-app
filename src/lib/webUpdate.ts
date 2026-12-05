import { create } from 'zustand';

/** A newer version of the site is downloaded and waiting for the member to switch to it. */
interface WebUpdate {
  waiting: boolean;
  /** Hidden for a while after «بعدين». */
  snoozed: boolean;
  apply: (() => void) | null;
  set: (apply: () => void) => void;
  snooze: () => void;
}

const SNOOZE_MS = 30 * 60 * 1000;
const CHECK_MS = 30 * 60 * 1000;

export const useWebUpdate = create<WebUpdate>()((set) => ({
  waiting: false,
  snoozed: false,
  apply: null,
  set: (apply) => {
    set({ waiting: true, snoozed: false, apply });
  },
  snooze: () => {
    set({ snoozed: true });
    window.setTimeout(() => {
      set({ snoozed: false });
    }, SNOOZE_MS);
  },
}));

/** An open tab never asks for a new version by itself: check now and then, and on return. */
export function watchForUpdates(registration: ServiceWorkerRegistration): void {
  const check = () => {
    void registration.update().catch(() => undefined);
  };
  window.setInterval(check, CHECK_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) check();
  });
}
