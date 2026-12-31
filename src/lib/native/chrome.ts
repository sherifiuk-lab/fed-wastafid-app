import { Capacitor } from '@capacitor/core';

/** Hides the splash screen (the status bar follows the look: src/lib/theme.ts). */
export async function setupNativeChrome(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const { SplashScreen } = await import('@capacitor/splash-screen');
  await SplashScreen.hide({ fadeOutDuration: 0 }).catch(() => undefined);
}
