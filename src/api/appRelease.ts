import type { TFunction } from 'i18next';
import { z } from 'zod';

/** The newest Android app on the site (functions/api/app/latest.ts). */
export interface LatestAndroidApp {
  versionCode: number;
  versionName: string;
  notes: string;
  bytes: number;
  url: string;
}

const latestSchema = z.union([
  z.object({
    available: z.literal(true),
    versionCode: z.number().int().positive(),
    versionName: z.string(),
    notes: z.string(),
    bytes: z.number(),
    url: z.url(),
  }),
  z.object({ available: z.literal(false) }),
]);

/** Absolute in the Android/iOS app, relative on the site. */
function endpoint(): string {
  const base = (import.meta.env.VITE_PUBLIC_URL ?? '').trim() || '/';
  return `${base.replace(/\/?$/, '/')}api/app/latest`;
}

/** Null before the first release, offline, or where the endpoint doesn't exist (dev). */
export async function getLatestAndroidApp(): Promise<LatestAndroidApp | null> {
  try {
    const res = await fetch(endpoint(), { cache: 'no-store' });
    const parsed = latestSchema.safeParse(await res.json());
    if (!parsed.success || !parsed.data.available) return null;
    const { versionCode, versionName, notes, bytes, url } = parsed.data;
    return { versionCode, versionName, notes, bytes, url };
  } catch {
    return null;
  }
}

/** "4.2 ميجا" */
export const megabytes = (bytes: number) => (bytes / 1_048_576).toFixed(1);

/** «نزّل تطبيق أندرويد (8.5 ميجا)», without the size when it isn't known. */
export const apkButtonText = (t: TFunction, bytes: number) =>
  bytes > 0 ? t('install.apkButton', { size: megabytes(bytes) }) : t('install.apkButtonPlain');
