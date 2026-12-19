import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { getSupabase } from '@/api/client';
import { queryKeys } from '@/features/account/queries';

/** The Realtime topic the database broadcasts on (supabase/migrations/*_live_broadcast.sql). */
export const LIVE_TOPIC = 'fw-live';

/** What each changed table refreshes. */
const KEYS: Record<string, readonly (readonly unknown[])[]> = {
  ads: [queryKeys.ads],
  coupons: [['coupons']],
  rewards: [queryKeys.rewards, ['draws']],
  draw_rounds: [['draws'], ['my-draws']],
};

/**
 * Longest random wait before refetching, per table. Spreading the refetch over a few seconds
 * keeps one change from making every open app call the database in the same second. Draws wait
 * least: the wheel starts from the server's draw time, so a short wait never desyncs it.
 */
const MAX_DELAY_MS: Record<string, number> = { draw_rounds: 1_500, rewards: 3_000 };
const DEFAULT_MAX_DELAY_MS = 8_000;

export function refetchDelay(table: string, random = Math.random): number {
  return Math.floor(random() * (MAX_DELAY_MS[table] ?? DEFAULT_MAX_DELAY_MS));
}

/**
 * Public data refreshes soon after it changes: ads, coupons, rewards and draw rounds.
 *
 * The database sends a small Broadcast message ("table X changed", no row data) and each app
 * refetches through its normal queries after a short random wait. Several changes to one table
 * inside that wait cost one refetch. Polling in each query stays as the safety net.
 *
 * Ad views (ad_stats) and community numbers (community_counters) are NOT live on purpose:
 * they change on every ad view, and a live channel made every open browser refetch on every
 * view, so load grew with users x views and took the site down on 11 Dec 2026. Their own
 * polling (home/queries.ts) keeps them fresh within a minute or two.
 */
export function useLiveUpdates() {
  const queryClient = useQueryClient();
  useEffect(() => {
    let supabase: ReturnType<typeof getSupabase>;
    try {
      supabase = getSupabase();
    } catch {
      return;
    }
    const pending = new Map<string, ReturnType<typeof setTimeout>>();
    const channel = supabase
      .channel(LIVE_TOPIC)
      .on('broadcast', { event: 'changed' }, (message: { payload?: { t?: unknown } }) => {
        const table = typeof message.payload?.t === 'string' ? message.payload.t : '';
        const keys = KEYS[table];
        if (!keys || pending.has(table)) return;
        pending.set(
          table,
          setTimeout(() => {
            pending.delete(table);
            for (const queryKey of keys) void queryClient.invalidateQueries({ queryKey });
          }, refetchDelay(table)),
        );
      })
      .subscribe();
    return () => {
      for (const timer of pending.values()) clearTimeout(timer);
      pending.clear();
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);
}
