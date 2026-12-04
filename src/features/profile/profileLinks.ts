export const MAX_LINKS = 4;

/** Typed link -> https URL ("" when it cannot be one). A bare domain gets https://. */
export function normalizeLink(raw: string): string {
  const v = raw.trim();
  if (!v) return '';
  const url = /^https?:\/\//i.test(v) ? v.replace(/^http:\/\//i, 'https://') : `https://${v}`;
  try {
    const u = new URL(url);
    return u.hostname.includes('.') ? u.toString() : '';
  } catch {
    return '';
  }
}

/** Clean list: valid, unique, at most MAX_LINKS. */
export function cleanLinks(raw: readonly string[]): string[] {
  return [...new Set(raw.map(normalizeLink).filter(Boolean))].slice(0, MAX_LINKS);
}

/** Local +20 / 20 / 01x... -> 01xxxxxxxxx ("" when empty, null when invalid). */
export function normalizeEgPhone(raw: string): string | null {
  const d = raw.replace(/[\s-]/g, '').replace(/^\+?20/, '0');
  if (!d) return '';
  return /^01[0125]\d{8}$/.test(d) ? d : null;
}
