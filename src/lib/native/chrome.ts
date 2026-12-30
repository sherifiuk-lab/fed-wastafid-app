import { Capacitor } from '@capacitor/core';

/** Status bar in the header colour with light icons, then hide the splash screen. */
export async function setupNativeChrome(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const [{ StatusBar, Style }, { SplashScreen }] = await Promise.all([
    import('@capacitor/status-bar'),
    import('@capacitor/splash-screen'),
  ]);
  await StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
  if (Capacitor.getPlatform() === 'android') {
    await StatusBar.setBackgroundColor({ color: '#06302a' }).catch(() => undefined);
  }
  await SplashScreen.hide({ fadeOutDuration: 0 }).catch(() => undefined);
}
