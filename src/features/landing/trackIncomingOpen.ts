import { trackOpen } from '@/api/home';
import { getDeviceId } from '@/lib/device';
import type { LaunchParams } from '@/lib/links';

/** Per-link marker, same as the current app: `fw_open_<ref>_<ad or ->`. */
export const openKey = (refPhone: string, adId: string | null) =>
  `fw_open_${refPhone}_${adId ?? '-'}`;

/**
 * Reports an incoming link open once per device and link (HANDOFF §3.3). Skipped when the
 * member opens their own link; the server repeats every check and decides the points.
 */
export async function trackIncomingOpen(
  launch: Pick<LaunchParams, 'refPhone' | 'adId'>,
  myPhone: string | null,
): Promise<boolean> {
  const { refPhone, adId } = launch;
  if (!refPhone || refPhone === myPhone) return false;
  const key = openKey(refPhone, adId);
  try {
    if (localStorage.getItem(key)) return false;
  } catch {
    // storage blocked: still report, the server de-duplicates by device
  }
  try {
    await trackOpen(refPhone, adId, getDeviceId());
  } catch {
    return false;
  }
  try {
    localStorage.setItem(key, '1');
  } catch {
    // ignore
  }
  return true;
}
