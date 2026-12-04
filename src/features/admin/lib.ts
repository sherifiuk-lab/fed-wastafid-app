import { isPlayableLink, socialPlatform } from '@/lib/ads';

const BOM = String.fromCharCode(0xfeff);

/** CSV for Excel: UTF-8 BOM (so Arabic opens correctly), every cell quoted. */
export function toCsv(rows: readonly (readonly string[])[]): string {
  const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
  return `${BOM}${rows.map((r) => r.map(cell).join(',')).join('\n')}`;
}

/**
 * Cleans a pasted media URL: adds https://, upgrades http, and turns Dropbox / Google Drive
 * share links into direct file links.
 */
export function normalizeAdUrl(raw: string): string {
  let u = raw.trim();
  if (!u) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = `https://${u.replace(/^\/+/, '')}`;
  u = u.replace(/^http:\/\//i, 'https://');
  if (/^https:\/\/(www\.)?dropbox\.com\//i.test(u)) {
    u = /([?&])dl=\d/.test(u)
      ? u.replace(/([?&])dl=\d/, '$1raw=1')
      : `${u}${u.includes('?') ? '&' : '?'}raw=1`;
  }
  const drive =
    /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([A-Za-z0-9_-]+)/i.exec(u);
  if (drive?.[1]) u = `https://drive.google.com/uc?export=view&id=${drive[1]}`;
  return u;
}

export type AdUrlProblem = 'badUrl' | 'social' | null;

/** Videos on YouTube, Facebook, TikTok and Instagram play inline; other social pages don't. */
export function adUrlProblem(url: string): AdUrlProblem {
  if (!/^https:\/\//i.test(url)) return 'badUrl';
  if (socialPlatform(url) && !isPlayableLink(url)) return 'social';
  return null;
}

/** ISO time n weeks from now. */
export const weeksFromNow = (weeks: number, now = Date.now()) =>
  new Date(now + weeks * 7 * 86_400_000).toISOString();

/** ISO → value for <input type="datetime-local"> in the device's time zone. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** <input type="datetime-local"> value → ISO, or null when empty/invalid. */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Moves item `index` one step and renumbers sort_order 1..n. */
export function reorder(
  list: readonly { id: string }[],
  index: number,
  delta: -1 | 1,
): { id: string; sort_order: number }[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return [];
  const next = [...list];
  const [moved] = next.splice(index, 1);
  if (!moved) return [];
  next.splice(target, 0, moved);
  return next.map((item, i) => ({ id: item.id, sort_order: i + 1 }));
}

/**
 * Moves item `index` one step inside a sub-list (e.g. one category's ads) without touching the
 * rest: the sub-list keeps the same set of sort_order values, only shuffled among its items.
 */
export function reorderWithin(
  list: readonly { id: string; sort_order: number }[],
  index: number,
  delta: -1 | 1,
): { id: string; sort_order: number }[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return [];
  const pool: number[] = [];
  for (const v of list.map((x) => x.sort_order).sort((a, b) => a - b))
    pool.push(Math.max(v, (pool[pool.length - 1] ?? Number.NEGATIVE_INFINITY) + 1));
  const next = [...list];
  const [moved] = next.splice(index, 1);
  if (!moved) return [];
  next.splice(target, 0, moved);
  return next.map((item, i) => ({ id: item.id, sort_order: pool[i] ?? i + 1 }));
}
