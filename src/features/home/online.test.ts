import { afterEach, describe, expect, it, vi } from 'vitest';
import { startPresence, useOnline, type PresenceChannel, type PresenceClient } from './online';

function fakeClient() {
  const state: Record<string, unknown> = {};
  let onSync: () => void = () => undefined;
  const track = vi.fn(() => Promise.resolve('ok'));
  const untrack = vi.fn(() => Promise.resolve('ok'));
  const channelFn = vi.fn((): PresenceChannel => channel);
  const channel: PresenceChannel = {
    on: (_t, _f, cb) => {
      onSync = cb;
      return channel;
    },
    subscribe: (cb) => {
      cb?.('SUBSCRIBED');
      return channel;
    },
    presenceState: () => state,
    track,
    untrack,
  };
  const client: PresenceClient = { channel: channelFn };
  return { client, channelFn, track, untrack, state, sync: () => onSync() };
}

afterEach(() => {
  useOnline.setState({ count: null });
});

describe('online presence', () => {
  it('joins keyed by device and counts distinct devices', () => {
    const f = fakeClient();
    const stop = startPresence(f.client);
    expect(f.channelFn).toHaveBeenCalledWith('online', {
      config: { presence: { key: expect.any(String) as string } },
    });
    expect(f.track).toHaveBeenCalledOnce();
    f.state.a = [{}];
    f.state.b = [{}, {}];
    f.sync();
    expect(useOnline.getState().count).toBe(2);
    stop();
    expect(f.untrack).toHaveBeenCalled();
  });

  it('leaves while the app is in the background and comes back', () => {
    const f = fakeClient();
    const stop = startPresence(f.client);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(f.untrack).toHaveBeenCalledOnce();
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(f.track).toHaveBeenCalledTimes(2);
    hidden.mockRestore();
    stop();
  });
});
