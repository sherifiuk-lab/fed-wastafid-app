import { afterEach, describe, expect, it, vi } from 'vitest';
import { whenSettled } from './whenSettled';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('whenSettled', () => {
  it('waits for the settle time after load, then for an idle moment', () => {
    vi.useFakeTimers();
    const idle = vi.fn((cb: () => void) => {
      cb();
      return 1;
    });
    vi.stubGlobal('requestIdleCallback', idle);
    const fn = vi.fn();
    whenSettled(fn, 1000); // jsdom's document is already loaded
    vi.advanceTimersByTime(999);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(idle).toHaveBeenCalledWith(fn, { timeout: 5000 });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('uses the timer alone where there is no requestIdleCallback (Safari)', () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestIdleCallback', undefined);
    const fn = vi.fn();
    whenSettled(fn, 1000);
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
