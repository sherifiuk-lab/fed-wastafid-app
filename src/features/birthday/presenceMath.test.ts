import { describe, expect, it } from 'vitest';
import { isActive, MAX_BATCH_S, percent, takeBatch, wholeMinutes } from './presenceMath';

describe('presence math', () => {
  it('counts only a visible screen with recent activity', () => {
    expect(isActive(true, 1_000, 30_000)).toBe(true);
    expect(isActive(true, 1_000, 70_000)).toBe(false);
    expect(isActive(false, 1_000, 2_000)).toBe(false);
  });

  it('sends at most one batch and keeps the rest', () => {
    expect(takeBatch(300)).toEqual({ send: 300, rest: 0 });
    expect(takeBatch(1000)).toEqual({ send: MAX_BATCH_S, rest: 1000 - MAX_BATCH_S });
    expect(takeBatch(-4)).toEqual({ send: 0, rest: 0 });
  });

  it('turns seconds into whole minutes and a bar percentage', () => {
    expect(wholeMinutes(599)).toBe(9);
    expect(percent(900, 1800)).toBe(50);
    expect(percent(5000, 1800)).toBe(100);
    expect(percent(10, 0)).toBe(0);
  });
});
