import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { getSupabase } from '@/api/client';
import { getDeviceId } from './device';

/**
 * Tells the server which version this device runs (table app_versions), so after a release we
 * can see how many phones switched. One small call, at most once a day per version, a few
 * seconds after start so it never slows the first screen. No phone, name or token.
 */

const SENT_KEY = 'fw-app-open';
const SEND_AFTER_MS = 6_000;

/** android / ios, or for the site: pwa (installed to the home screen) or web (a browser tab). */
export function platformName(native: string, standalone: boolean): string {
  if (native !== 'web') return native;
  return standalone ? 'pwa' : 'web';
}

/** The mark saved after a send: the same version on the same day is not sent again. */
export function sentMark(version: string, now: Date): string {
  return `${version}|${now.toISOString().slice(0, 10)}`;
}

function isStandalone(): boolean {
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

async function send(): Promise<void> {
  const version = __BUNDLE_VERSION__.slice(0, 7);
  const mark = sentMark(version, new Date());
  try {
    if (localStorage.getItem(SENT_KEY) === mark) return;
  } catch {
    // Storage blocked: send once for this open.
  }
  const native = Capacitor.getPlatform();
  const app = Capacitor.isNativePlatform()
    ? ((await App.getInfo().catch(() => null))?.version ?? '')
    : '';
  const { error } = await getSupabase().rpc('log_app_open', {
    p_device: getDeviceId(),
    p_version: version,
    p_platform: platformName(native, isStandalone()),
    p_app: app,
  });
  if (error) return;
  try {
    localStorage.setItem(SENT_KEY, mark);
  } catch {
    // Nothing to keep.
  }
}

export function reportAppOpen(): void {
  window.setTimeout(() => {
    send().catch(() => undefined);
  }, SEND_AFTER_MS);
}
