/** «×» on the day's line: hidden until tomorrow; three days running, for a week. */
export interface Hidden {
  day: string;
  run: number;
  /** The last day it stays hidden. */
  until: string;
}

const KEY = 'fw_day_line';
const WEEK = 7;

const add = (day: string, n: number) =>
  new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export const cairoDay = (d = new Date()) =>
  d.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

export function hide(before: Hidden | null, today: string): Hidden {
  const run = before && add(before.day, 1) === today ? before.run + 1 : 1;
  return run >= 3
    ? { day: today, run: 0, until: add(today, WEEK - 1) }
    : { day: today, run, until: today };
}

export const isHidden = (h: Hidden | null, today: string) => Boolean(h && today <= h.until);

export function readHidden(phone: string): Hidden | null {
  try {
    const v = JSON.parse(localStorage.getItem(`${KEY}:${phone}`) ?? 'null') as Hidden | null;
    return v && typeof v.until === 'string' ? v : null;
  } catch {
    return null;
  }
}

export function writeHidden(phone: string, h: Hidden): void {
  try {
    localStorage.setItem(`${KEY}:${phone}`, JSON.stringify(h));
  } catch {
    /* private mode: until the app closes */
  }
}
