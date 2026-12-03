import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

/**
 * What kind of native app this is, read from its version name, which the release workflow
 * writes as `1.0.<run>-<channel>[+push].n<native level>` (e.g. `1.0.7-site+push.n1`):
 *   channel     'site' (APK from rontab.com: says when a new APK is out) or 'play' (Google Play)
 *   push        Firebase is set up in this build (registering without it closes the app)
 *   nativeLevel which native plugins it has; live updates only apply bundles of the same level
 * Test builds ("1.0") and the web have none of these.
 */
export interface AppFlavor {
  channel: 'site' | 'play' | null;
  push: boolean;
  nativeLevel: number | null;
}

const NONE: AppFlavor = { channel: null, push: false, nativeLevel: null };

export function parseFlavor(versionName: string): AppFlavor {
  const channel = /-(site|play)\b/.exec(versionName)?.[1] as 'site' | 'play' | undefined;
  const level = /\.n(\d+)$/.exec(versionName)?.[1];
  return {
    channel: channel ?? null,
    push: /\+push\b/.test(versionName),
    nativeLevel: level ? Number(level) : null,
  };
}

let cached: Promise<AppFlavor> | null = null;

export function getAppFlavor(): Promise<AppFlavor> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve(NONE);
  cached ??= App.getInfo()
    .then((info) => parseFlavor(info.version))
    .catch(() => NONE);
  return cached;
}
