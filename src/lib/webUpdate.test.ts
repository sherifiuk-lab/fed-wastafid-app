import { afterEach, describe, expect, it, vi } from 'vitest';
import { refreshSite } from './refreshSite';
import { SWITCH_MS, switchToWaiting, useWebUpdate } from './webUpdate';

vi.mock('./refreshSite', () => ({ refreshSite: vi.fn(() => Promise.resolve()) }));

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

describe('switching to the waiting version', () => {
  const setUp = (registration: unknown, onLine = true) => {
    vi.useFakeTimers();
    vi.mocked(refreshSite).mockClear();
    const sw = Object.assign(new EventTarget(), {
      getRegistration: () => Promise.resolve(registration),
    });
    vi.stubGlobal('navigator', { onLine, serviceWorker: sw });
    return sw;
  };
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    useWebUpdate.setState({ busy: false });
  });

  it('tells the waiting copy, and reloads once when it takes over', async () => {
    const postMessage = vi.fn();
    const sw = setUp({ waiting: { postMessage }, active: {} });
    const reload = vi.fn();
    switchToWaiting(reload);
    switchToWaiting(reload);
    await vi.advanceTimersByTimeAsync(10);
    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'SKIP_WAITING' });
    expect(reload).not.toHaveBeenCalled();
    sw.dispatchEvent(new Event('controllerchange'));
    await vi.advanceTimersByTimeAsync(SWITCH_MS);
    expect(reload).toHaveBeenCalledOnce();
    expect(refreshSite).not.toHaveBeenCalled();
  });

  it('reloads at once when another tab already switched', async () => {
    setUp({ waiting: null, installing: null, active: {} });
    const reload = vi.fn();
    switchToWaiting(reload);
    await vi.advanceTimersByTimeAsync(10);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('loads the site afresh when nothing answers, but not offline', async () => {
    setUp({ waiting: { postMessage: vi.fn() }, active: {} });
    switchToWaiting(vi.fn());
    await vi.advanceTimersByTimeAsync(SWITCH_MS);
    expect(refreshSite).toHaveBeenCalledOnce();

    useWebUpdate.setState({ busy: false });
    setUp({ waiting: { postMessage: vi.fn() }, active: {} }, false);
    switchToWaiting(vi.fn());
    await vi.advanceTimersByTimeAsync(SWITCH_MS);
    expect(refreshSite).not.toHaveBeenCalled();
    expect(useWebUpdate.getState().busy).toBe(false);
  });
});
