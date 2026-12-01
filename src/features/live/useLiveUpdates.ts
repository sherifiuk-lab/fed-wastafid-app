import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { getSupabase } from '@/api/client';
import { queryKeys } from '@/features/account/queries';

/** How often personal data (points, notifications, numbers) refreshes while the app is open. */
export const PERSONAL_REFRESH_MS = 15_000;

/**
 * Public data updates the moment it changes, through Supabase Realtime: ads, rewards,
 * community numbers and ad views. (Draw rounds have their own channel in rewards/queries.)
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
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ad_stats' },
        refresh(queryKeys.adViews),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'community_counters' },
        refresh(queryKeys.communityStats),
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
