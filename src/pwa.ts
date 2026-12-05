import { Capacitor } from '@capacitor/core';
import { useWebUpdate, watchForUpdates } from '@/lib/webUpdate';

/**
 * Service worker for the installed web app (offline app shell). The native app ships its
 * files inside the package, so it never registers one. A new version waits until the member
 * taps «حدّث دلوقتي» (a banner), so nothing reloads in the middle of filling a form.
 */
export function registerServiceWorker(): void {
  if (Capacitor.isNativePlatform() || import.meta.env.DEV || !('serviceWorker' in navigator))
    return;
  void import('virtual:pwa-register').then(({ registerSW }) => {
    const update = registerSW({
      immediate: true,
      onNeedRefresh() {
        useWebUpdate.getState().set(() => {
          void update(true);
        });
      },
      onRegisteredSW(_url, registration) {
        if (registration) watchForUpdates(registration);
      },
    });
  });
}
