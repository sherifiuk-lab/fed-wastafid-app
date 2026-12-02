import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ONLINE_PING_MS, startOnlinePing } from './online';

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('online heartbeat', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setHidden(false);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('pings at once with this device, then once a minute', () => {
    const ping = vi.fn(() => Promise.resolve());
    const stop = startOnlinePing(ping);
    expect(ping).toHaveBeenCalledTimes(1);
    expect(ping).toHaveBeenCalledWith(expect.stringMatching(/^[A-Za-z0-9-]{8,64}$/));
    vi.advanceTimersByTime(ONLINE_PING_MS * 3);
    expect(ping).toHaveBeenCalledTimes(4);
    stop();
  });

  it('is silent in the background and pings again when the app comes back', () => {
    const ping = vi.fn(() => Promise.resolve());
    const stop = startOnlinePing(ping);
    ping.mockClear();
    setHidden(true);
    vi.advanceTimersByTime(ONLINE_PING_MS * 3);
    expect(ping).not.toHaveBeenCalled();
    setHidden(false);
    expect(ping).toHaveBeenCalledTimes(1);
    stop();
  });

  it('stops pinging and ignores a failing server', async () => {
    const ping = vi.fn(() => Promise.reject(new Error('offline')));
    const stop = startOnlinePing(ping);
    await Promise.resolve();
    stop();
    ping.mockClear();
    vi.advanceTimersByTime(ONLINE_PING_MS * 2);
    expect(ping).not.toHaveBeenCalled();
  });
});
