/**
 * When a waiting new version of the site may switch by itself without losing anything: right
 * after the site opens (before the member touches it), or when they come back after a while.
 * Otherwise the «حدّث دلوقتي» banner stays the way, so nothing reloads in the middle of a form.
 */
export const FRESH_MS = 15_000;
export const AWAY_MS = 3 * 60_000;

export function safeToApply(s: {
  now: number;
  openedAt: number;
  touched: boolean;
  /** When the tab was last hidden, if it was and just came back. */
  hiddenAt: number | null;
}): boolean {
  if (!s.touched && s.now - s.openedAt < FRESH_MS) return true;
  return s.hiddenAt !== null && s.now - s.hiddenAt >= AWAY_MS;
}
