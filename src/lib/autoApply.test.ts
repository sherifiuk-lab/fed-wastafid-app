import { describe, expect, it } from 'vitest';
import { AWAY_MS, FRESH_MS, safeToApply } from './autoApply';

describe('switching to a new site version by itself', () => {
  const openedAt = 1_000_000;
  it('right after opening, before any touch', () => {
    expect(safeToApply({ now: openedAt + 5_000, openedAt, touched: false, hiddenAt: null })).toBe(
      true,
    );
    expect(safeToApply({ now: openedAt + 5_000, openedAt, touched: true, hiddenAt: null })).toBe(
      false,
    );
    expect(
      safeToApply({ now: openedAt + FRESH_MS, openedAt, touched: false, hiddenAt: null }),
    ).toBe(false);
  });
  it('on coming back after a while away, not after a quick look elsewhere', () => {
    const now = openedAt + 3_600_000;
    expect(safeToApply({ now, openedAt, touched: true, hiddenAt: now - AWAY_MS })).toBe(true);
    expect(safeToApply({ now, openedAt, touched: true, hiddenAt: now - 10_000 })).toBe(false);
  });
});
