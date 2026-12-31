import { create } from 'zustand';
import { refreshSite } from './refreshSite';

/** A newer version of the site is downloaded and waiting for the member to switch to it. */
interface WebUpdate {
  waiting: boolean;
  /** Hidden for a while after «بعدين». */
  snoozed: boolean;
  apply: (() => void) | null;
  set: (apply: () => void) => void;
  snooze: () => void;
  /** Tapped: the new version is being switched to. */
  busy: boolean;
}

const SNOOZE_MS = 30 * 60 * 1000;
const CHECK_MS = 30 * 60 * 1000;
export const SWITCH_MS = 4000;

export const useWebUpdate = create<WebUpdate>()((set) => ({
  waiting: false,
  snoozed: false,
  apply: null,
  busy: false,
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

/**
 * Switches to the waiting version. The library alone did nothing when another tab had already
 * switched, or when the site's first visit was this very tab, so: tell the waiting copy, reload
 * once it takes over, and if that does not happen within seconds load the site afresh.
 */
export function switchToWaiting(reload = () => window.location.reload()): void {
  if (useWebUpdate.getState().busy) return;
  useWebUpdate.setState({ busy: true });
  let done = false;
  const finish = (how: () => void) => {
    if (done) return;
    done = true;
    window.clearTimeout(timer);
    how();
  };
  const timer = window.setTimeout(() => {
    // Offline, the copy on the phone is all there is: keep it, and let them tap again.
    if (navigator.onLine) finish(() => void refreshSite());
    else useWebUpdate.setState({ busy: false });
  }, SWITCH_MS);
  navigator.serviceWorker.addEventListener(
    'controllerchange',
    () => {
      finish(reload);
    },
    { once: true },
  );
  navigator.serviceWorker
    .getRegistration()
    .then((registration) => {
      if (registration?.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' });
      // Another tab already switched: this one only has to load it.
      else if (registration?.active && !registration.installing) finish(reload);
    })
    .catch(() => undefined);
}
