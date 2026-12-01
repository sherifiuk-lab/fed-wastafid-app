import { useQuery } from '@tanstack/react-query';
import { getAds, getCommunityStats, getRewardSummaries, getShareStats } from '@/api/home';
import { queryKeys } from '@/features/account/queries';
import { useSession } from '@/state/session';

export function useAds() {
  return useQuery({ queryKey: queryKeys.ads, queryFn: getAds, staleTime: 60_000 });
}

export function useRewardSummaries() {
  return useQuery({
    queryKey: queryKeys.rewards,
    queryFn: getRewardSummaries,
    staleTime: 5 * 60_000,
  });
}

export function useShareStats() {
  const phone = useSession((s) => s.account?.phone);
  return useQuery({
    queryKey: queryKeys.shareStats(phone ?? ''),
    queryFn: () => getShareStats(phone ?? ''),
    enabled: Boolean(phone),
    staleTime: 15_000,
  });
}

export function useCommunityStats() {
  return useQuery({
    queryKey: ['communityStats'],
    queryFn: getCommunityStats,
    staleTime: 5 * 60_000,
  });
}
