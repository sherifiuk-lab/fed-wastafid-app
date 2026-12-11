import { describe, expect, it } from 'vitest';
import { batch, clock, IDLE_LIMIT_MS, liveSeconds, MAX_BATCH_S, pct, tick } from './trackerMath';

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
    expect(clock(3 * 3600 + 20 * 60 + 9)).toBe('3:20:09');
    expect(clock(59.9)).toBe('0:00:59');
    expect(clock(125 * 3600)).toBe('125:00:00');
    expect(clock(-5)).toBe('0:00:00');
    expect(pct(25, 50)).toBe(50);
    expect(pct(80, 50)).toBe(100);
    expect(pct(3, 0)).toBe(100);
  });
  it('shows unsent seconds only up to the daily caps', () => {
    const pending = { app: 100, ad: 40 };
    expect(liveSeconds(pending)).toEqual({ app: 100, ad: 40 });
    expect(liveSeconds(pending, { app: 950, ad: 0 }, { app: 1000, ad: 500 })).toEqual({
      app: 50,
      ad: 40,
    });
    expect(liveSeconds(pending, { app: 0, ad: 490 }, { app: 1000, ad: 500 })).toEqual({
      app: 100,
      ad: 10,
    });
    expect(liveSeconds(pending, { app: 1000, ad: 0 }, { app: 1000, ad: 500 })).toEqual({
      app: 0,
      ad: 0,
    });
  });
});
