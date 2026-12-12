/**
 * Moving to a new domain (rontab.com) gives the browser a fresh, empty storage. The redirect
 * page on the old domain reads the member's saved session and passes it in the URL
 * fragment (`#fw-handoff=…`, never sent to any server); the app stores it and removes it
 * from the address bar before anything else runs, so members stay signed in.
 */
export const HANDOFF_PREFIX = '#fw-handoff=';

/** Keys the redirect page may carry over (web storage keys, as written by the app). */
const KEYS = [
  'CapacitorStorage.fw_session_v1',
  'CapacitorStorage.fw_referral_v1',
  'wa_fb_user_v6',
  'fw_device_id',
] as const;
type HandoffKey = (typeof KEYS)[number];

const TOKEN = /^[0-9a-f]{64}$/;
const PHONE = /^01[0125][0-9]{8}$/;

function decode(fragment: string): Partial<Record<HandoffKey, unknown>> | null {
  try {
    const b64 = fragment.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const data: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

/** Only well-formed values are kept: a session must name a valid phone and token. */
function valid(key: HandoffKey, value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 100_000) return false;
  if (key === 'fw_device_id') return /^[A-Za-z0-9-]{8,64}$/.test(value);
  try {
    const v = JSON.parse(value) as { phone?: unknown; token?: unknown; refPhone?: unknown };
    if (key === 'CapacitorStorage.fw_referral_v1') return typeof v.refPhone === 'string';
    if (typeof v.phone !== 'string' || !PHONE.test(v.phone)) return false;
    return key === 'wa_fb_user_v6' || (typeof v.token === 'string' && TOKEN.test(v.token));
  } catch {
    return false;
  }
}

/** Run once at startup, before the app reads storage. Returns true when something was imported. */
export function importHandoff(loc: Location = window.location, store?: Storage): boolean {
  if (!loc.hash.startsWith(HANDOFF_PREFIX)) return false;
  const data = decode(loc.hash.slice(HANDOFF_PREFIX.length));
  // Always drop the fragment from the address bar and history.
  window.history.replaceState(null, '', loc.pathname + loc.search);
  if (!data) return false;
  let imported = false;
  // Read only here: touching `localStorage` throws where the browser blocks storage (some
  // in-app browsers, cookies off), and this runs before the app has drawn anything.
  try {
    const target = store ?? localStorage;
    for (const key of KEYS) {
      const value = data[key];
      // Never overwrite something this domain already has.
      if (valid(key, value) && target.getItem(key) === null) {
        target.setItem(key, value);
        imported = true;
      }
    }
  } catch {
    // Storage blocked: the member signs in again instead of seeing a white screen.
  }
  return imported;
}
