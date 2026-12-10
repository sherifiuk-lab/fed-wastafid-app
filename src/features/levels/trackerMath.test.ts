import { describe, expect, it } from 'vitest';
import { batch, hm, IDLE_LIMIT_MS, MAX_BATCH_S, pct, tick } from './trackerMath';

describe('level tracker', () => {
  const now = 1_000_000;
  it('counts a second only on screen with a recent touch', () => {
    const p = { app: 0, ad: 0 };
    expect(tick(p, { visible: true, lastTouchMs: now - 1000, nowMs: now, ad: false })).toEqual({
      app: 1,
      ad: 0,
    });
    expect(tick(p, { visible: false, lastTouchMs: now, nowMs: now, ad: true })).toEqual(p);
    expect(
      tick(p, { visible: true, lastTouchMs: now - IDLE_LIMIT_MS - 1, nowMs: now, ad: true }),
    ).toEqual(p);
  });
  it('counts ad seconds inside app seconds', () => {
    expect(
      tick({ app: 3, ad: 1 }, { visible: true, lastTouchMs: now, nowMs: now, ad: true }),
    ).toEqual({ app: 4, ad: 2 });
  });
  it('sends at most one batch, ads never more than the app time', () => {
    const { send, rest } = batch({ app: MAX_BATCH_S + 40, ad: MAX_BATCH_S + 40 });
    expect(send).toEqual({ app: MAX_BATCH_S, ad: MAX_BATCH_S });
    expect(rest).toEqual({ app: 40, ad: 40 });
  });
  it('formats hours and progress', () => {
    expect(hm(3 * 3600 + 20 * 60 + 59)).toEqual({ h: 3, m: 20 });
    expect(pct(25, 50)).toBe(50);
    expect(pct(80, 50)).toBe(100);
    expect(pct(3, 0)).toBe(100);
  });
});
