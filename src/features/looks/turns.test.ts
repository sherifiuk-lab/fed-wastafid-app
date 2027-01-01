import { describe, expect, it } from 'vitest';
import { stripOf, type Turns } from './turns';

const day = (n: number) => new Date(Date.UTC(2027, 0, 1 + n)).toISOString().slice(0, 10);
/** The strips of a member who opens the app on these days. */
function seen(days: number[]) {
  const turns: Turns = {};
  return days.map((n) => {
    const s = stripOf(turns, day(n));
    if (s) turns[s] = day(n);
    return s;
  });
}

describe('the weekly strips', () => {
  it('come once a week each, on different days', () => {
    const month = seen(Array.from({ length: 28 }, (_, i) => i));
    const on = (s: string) => month.flatMap((x, i) => (x === s ? [i] : []));
    expect(on('theme')).toEqual([0, 7, 14, 21]);
    expect(on('font')).toEqual([3, 10, 17, 24]);
  });

  it('stay all their day, and never follow each other after a long absence', () => {
    expect(seen([0, 0, 3, 3, 40, 41, 42, 43])).toEqual([
      'theme',
      'theme',
      'font',
      'font',
      'theme',
      null,
      null,
      'font',
    ]);
  });
});
