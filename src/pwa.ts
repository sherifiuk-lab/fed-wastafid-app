import { Capacitor } from '@capacitor/core';

/**
 * Service worker for the installed web app (offline app shell). The native app ships its
 * files inside the package, so it never registers one.
 */
export function registerServiceWorker(): void {
  if (Capacitor.isNativePlatform() || import.meta.env.DEV || !('serviceWorker' in navigator))
    return;
  void import('virtual:pwa-register').then(({ registerSW }) => {
    registerSW({ immediate: true });
  });
}
