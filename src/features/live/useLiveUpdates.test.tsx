import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSupabase } from '@/api/client';
import { LIVE_TOPIC, refetchDelay, useLiveUpdates } from './useLiveUpdates';

vi.mock('@/api/client', () => ({ getSupabase: vi.fn() }));

type Handler = (message: { payload?: { t?: unknown } }) => void;

function fakeSupabase() {
  const handlers: Handler[] = [];
  const channel = {
    on: vi.fn((_type: string, _filter: unknown, handler: Handler) => {
      handlers.push(handler);
      return channel;
    }),
    subscribe: vi.fn(() => channel),
  };
  const client = {
    channel: vi.fn(() => channel),
    removeChannel: vi.fn(() => Promise.resolve('ok')),
  };
  const send = (t: unknown) => {
    for (const h of handlers) h({ payload: { t } });
  };
  return { client, channel, send };
}

describe('refetchDelay', () => {
  it('waits least for draws and never past each limit', () => {
    expect(refetchDelay('draw_rounds', () => 0.999)).toBeLessThan(1_500);
    expect(refetchDelay('rewards', () => 0.999)).toBeLessThan(3_000);
    expect(refetchDelay('ads', () => 0.999)).toBeLessThan(8_000);
    expect(refetchDelay('ads', () => 0)).toBe(0);
  });
});

describe('useLiveUpdates', () => {
  let queryClient: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  beforeEach(() => {
    vi.useFakeTimers();
    queryClient = new QueryClient();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('listens to the broadcast topic and refetches once per burst, after a delay', () => {
    const fake = fakeSupabase();
    vi.mocked(getSupabase).mockReturnValue(
      fake.client as unknown as ReturnType<typeof getSupabase>,
    );
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const { unmount } = renderHook(() => useLiveUpdates(), { wrapper });

    expect(fake.client.channel).toHaveBeenCalledWith(LIVE_TOPIC);
    expect(fake.channel.on).toHaveBeenCalledWith(
      'broadcast',
      { event: 'changed' },
      expect.any(Function),
    );

    fake.send('coupons');
    fake.send('coupons');
    fake.send('coupons');
    expect(invalidate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(8_000);
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['coupons'] });

    fake.send('draw_rounds');
    vi.advanceTimersByTime(1_500);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['draws'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['my-draws'] });

    unmount();
    expect(fake.client.removeChannel).toHaveBeenCalled();
  });

  it('ignores unknown tables and cancels pending refetches on unmount', () => {
    const fake = fakeSupabase();
    vi.mocked(getSupabase).mockReturnValue(
      fake.client as unknown as ReturnType<typeof getSupabase>,
    );
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const { unmount } = renderHook(() => useLiveUpdates(), { wrapper });

    fake.send('members');
    fake.send(42);
    fake.send('ads');
    unmount();
    vi.advanceTimersByTime(10_000);
    expect(invalidate).not.toHaveBeenCalled();
  });
});
