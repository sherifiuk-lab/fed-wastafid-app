/**
 * The two weekly strips on «الرئيسية»: the look, and the typeface. Each comes one day a week, at
 * least three days after the other, and has that day to itself. Kept on the phone, like what they
 * change.
 */
export type Strip = 'theme' | 'font';
export interface Turns {
  /** The last day each was shown (Cairo, YYYY-MM-DD). */
  theme?: string;
  font?: string;
  /** ✕ on this day. */
  hidden?: string;
}

const KEY = 'fw_look_strips';
const WEEK = 7;
const APART = 3;

const since = (day: string | undefined, today: string) =>
  day ? Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000) : Infinity;

/** The strip whose day it is, if any (also when ✕ hid it: the day stays its own). */
export function stripOf(turns: Turns, today: string): Strip | null {
  const theme = since(turns.theme, today);
  const font = since(turns.font, today);
  if (theme === 0) return 'theme';
  if (font === 0) return 'font';
  if (Math.min(theme, font) < APART) return null;
  const next = theme >= font ? 'theme' : 'font';
  return Math.max(theme, font) >= WEEK ? next : null;
}

export function readTurns(): Turns {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

export function writeTurns(change: Turns): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readTurns(), ...change }));
  } catch {
    /* private mode: it comes again at the next opening */
  }
}
