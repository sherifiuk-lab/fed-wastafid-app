import { afterEach, describe, expect, it, vi } from 'vitest';
import { useWebUpdate } from './webUpdate';

describe('web update banner state', () => {
  afterEach(() => {
    vi.useRealTimers();
    useWebUpdate.setState({ waiting: false, snoozed: false, apply: null });
  });

  it('shows when a version waits, hides on «بعدين» and comes back later', () => {
    vi.useFakeTimers();
    const apply = vi.fn();
    useWebUpdate.getState().set(apply);
    expect(useWebUpdate.getState().waiting).toBe(true);
    useWebUpdate.getState().snooze();
    expect(useWebUpdate.getState().snoozed).toBe(true);
    vi.advanceTimersByTime(31 * 60 * 1000);
    expect(useWebUpdate.getState().snoozed).toBe(false);
    useWebUpdate.getState().apply?.();
    expect(apply).toHaveBeenCalled();
  });
});
