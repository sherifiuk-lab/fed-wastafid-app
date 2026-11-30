import { Capacitor } from '@capacitor/core';

/** Query part of a shared link (`?r=…&ad=…`), or '' for anything else. */
export function linkSearch(url: string | null | undefined): string {
  if (!url) return '';
  try {
    return new URL(url).search;
  } catch {
    return '';
  }
}

/**
 * Launch parameters for this start. On the web they are in the address bar; in the native
 * app a shared link that opened it (Android App Link / iOS Universal Link) carries them.
 */
export async function launchSearch(): Promise<string> {
  if (window.location.search || !Capacitor.isNativePlatform()) return window.location.search;
  const { App } = await import('@capacitor/app');
  const launch = await App.getLaunchUrl().catch(() => undefined);
  return linkSearch(launch?.url);
}

/**
 * A link opened while the native app is already running: reload with its parameters so it
 * goes through exactly the same start-up as a fresh open (ad page, referral, open tracking).
 */
export function listenForAppLinks(): void {
  if (!Capacitor.isNativePlatform()) return;
  void import('@capacitor/app').then(({ App }) => {
    void App.addListener('appUrlOpen', ({ url }) => {
      const search = linkSearch(url);
      if (search && search !== window.location.search) window.location.search = search;
    });
  });
}
