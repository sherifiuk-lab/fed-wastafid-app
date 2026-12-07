import { describe, expect, it } from 'vitest';
import { badgeStates, nextBadge } from './badges';

describe('badges', () => {
  it('earns a badge at its day count', () => {
    expect(badgeStates(6).map((b) => b.earned)).toEqual([false, false, false]);
    expect(badgeStates(7).map((b) => b.earned)).toEqual([true, false, false]);
    expect(badgeStates(100).map((b) => b.earned)).toEqual([true, true, true]);
  });

  it('says how far the next badge is', () => {
    expect(nextBadge(0)).toEqual({ days: 7, left: 7 });
    expect(nextBadge(25)).toEqual({ days: 30, left: 5 });
    expect(nextBadge(100)).toBeNull();
  });
});
