import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { getSupabase } from '@/api/client';
import { queryKeys } from '@/features/account/queries';

/**
 * Public data updates the moment it changes, through Supabase Realtime: ads, coupons and
 * rewards. (Draw rounds have their own channel in rewards/queries.)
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
    const refresh = (key: readonly unknown[]) => () => {
      void queryClient.invalidateQueries({ queryKey: key });
    };
    const channel = supabase
      .channel('live-public')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ads' },
        refresh(queryKeys.ads),
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'coupons' }, () => {
        void queryClient.invalidateQueries({ queryKey: ['coupons'] });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rewards' }, () => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.rewards });
        void queryClient.invalidateQueries({ queryKey: ['draws'] });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);
}
