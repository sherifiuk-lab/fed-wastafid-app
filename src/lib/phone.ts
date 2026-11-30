/** Egyptian mobile numbers in local format: 010/011/012/015 + 8 digits. */
export const EGYPT_MOBILE_RE = /^01[0125]\d{8}$/;

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN = '۰۱۲۳۴۵۶۷۸۹';

/** Converts Arabic-Indic and Persian digits to ASCII digits. */
export function toLatinDigits(input: string): string {
  return input.replace(/[٠-٩۰-۹]/g, (ch) => {
    const ar = ARABIC_INDIC.indexOf(ch);
    return String(ar !== -1 ? ar : PERSIAN.indexOf(ch));
  });
}

/** Keeps ASCII digits only (after converting Arabic digits). */
export function digitsOnly(input: string): string {
  return toLatinDigits(input).replace(/\D/g, '');
}

/**
 * Normalizes any common way of writing an Egyptian mobile number
 * (+20 10…, 0020 10…, 20 10…, 10…, 010…) to the local 11-digit form, or null.
 */
export function normalizeEgyptianPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = digitsOnly(raw);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 12 && digits.startsWith('20')) digits = `0${digits.slice(2)}`;
  else if (digits.length === 10 && /^1[0125]/.test(digits)) digits = `0${digits}`;
  return EGYPT_MOBILE_RE.test(digits) ? digits : null;
}

export function isEgyptianMobile(value: string): boolean {
  return EGYPT_MOBILE_RE.test(value);
}

/** International form for wa.me links: 01012345678 -> 201012345678. */
export function toWhatsAppNumber(phone: string): string {
  const digits = digitsOnly(phone);
  return digits.startsWith('0') ? `2${digits}` : digits;
}

/** 01012345233 -> 010•••••233 (same mask the server uses for winners). */
export function maskPhone(phone: string): string {
  return `${phone.slice(0, 3)}•••••${phone.slice(-3)}`;
}
