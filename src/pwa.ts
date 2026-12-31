import { Capacitor } from '@capacitor/core';
import { safeToApply } from '@/lib/autoApply';
import { switchToWaiting, useWebUpdate, watchForUpdates } from '@/lib/webUpdate';
import { whenSettled } from '@/lib/whenSettled';

/**
 * Service worker for the installed web app (offline app shell). The native app ships its
 * files inside the package, so it never registers one. A new version waits until the member
 * taps «حدّث دلوقتي» (a banner), so nothing reloads in the middle of filling a form, except
 * right after the site opens or when the member comes back after a while (autoApply.ts):
 * members who never tap the banner were left on old versions.
 */
export function registerServiceWorker(): void {
  if (Capacitor.isNativePlatform() || import.meta.env.DEV || !('serviceWorker' in navigator))
    return;
  const openedAt = Date.now();
  let touched = false;
  const touch = () => {
    touched = true;
  };
  window.addEventListener('pointerdown', touch, { once: true, capture: true });
  window.addEventListener('keydown', touch, { once: true, capture: true });
  let hiddenAt: number | null = null;
  let waiting = false;
  const startServiceWorker = () =>
    import('virtual:pwa-register').then(({ registerSW }) => {
      const apply = () => {
        switchToWaiting();
      };
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          hiddenAt = Date.now();
          return;
        }
        if (waiting && safeToApply({ now: Date.now(), openedAt, touched, hiddenAt })) apply();
        hiddenAt = null;
      });
      registerSW({
        immediate: true,
        onNeedRefresh() {
          waiting = true;
          if (safeToApply({ now: Date.now(), openedAt, touched, hiddenAt: null })) {
            apply();
            return;
          }
          useWebUpdate.getState().set(apply);
        },
        onRegisteredSW(_url, registration) {
          if (registration) watchForUpdates(registration);
        },
      });
    });
  // A returning visitor already has the app shell: check for a new version right away, so
  // the update can still switch in the first seconds (autoApply.ts). A first visit installs
  // the whole shell; waiting for the page to settle leaves the network to the first ad video.
  if (navigator.serviceWorker.controller) {
    void startServiceWorker();
  } else {
    whenSettled(() => {
      void startServiceWorker();
    });
  }
}
