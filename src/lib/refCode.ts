import { EGYPT_MOBILE_RE, normalizeEgyptianPhone } from './phone';

/**
 * Referral code used in `?r=`: the phone number read as a base-10 integer and written
 * in base 36 (leading 0 dropped). Must stay compatible with links already shared.
 */
export function encodeRefCode(phone: string): string {
  const n = Number.parseInt(phone, 10);
  return Number.isFinite(n) && n > 0 ? n.toString(36) : '';
}

/** Accepts a base-36 code or a plain 01… number. Returns the phone, or null if invalid. */
export function decodeRefCode(code: string | null | undefined): string | null {
  const value = (code ?? '').trim();
  if (EGYPT_MOBILE_RE.test(value)) return value;
  if (!/^[0-9a-z]{5,8}$/i.test(value)) return null;
  const n = Number.parseInt(value, 36);
  if (!Number.isFinite(n)) return null;
  return normalizeEgyptianPhone(`0${String(n)}`);
}
