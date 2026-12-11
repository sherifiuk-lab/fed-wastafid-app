import { useQuery } from '@tanstack/react-query';
import { getAdViews } from '@/api/advertisers';
import {
  getAds,
  getCommunityStats,
  getHomeFaces,
  getRewardSummaries,
  getShareStats,
} from '@/api/home';
import { queryKeys } from '@/features/account/queries';
import { useSession } from '@/state/session';

export function useAds() {
  return useQuery({
    queryKey: queryKeys.ads,
    queryFn: getAds,
    staleTime: 60_000,
    // Realtime tells the page the moment an ad changes; this is only the safety net.
    refetchInterval: 300_000,
  });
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
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}

export function useCommunityStats() {
  return useQuery({
    queryKey: queryKeys.communityStats,
    queryFn: getCommunityStats,
    staleTime: 30_000,
    // Realtime keeps it live; this is only a fallback if the live connection drops.
    refetchInterval: 60_000,
  });
}

/** Faces above the ads: one light call every few minutes, no realtime (see home_faces). */
export function useHomeFaces() {
  const phone = useSession((s) => s.account?.phone);
  return useQuery({
    queryKey: queryKeys.homeFaces(phone ?? ''),
    queryFn: () => getHomeFaces(phone ?? ''),
    enabled: Boolean(phone),
    staleTime: 3 * 60_000,
    refetchInterval: 3 * 60_000,
  });
}

/** Views per ad (live through Realtime). */
export function useAdViews() {
  return useQuery({
    queryKey: queryKeys.adViews,
    queryFn: getAdViews,
    staleTime: 60_000,
    refetchInterval: 120_000,
  });
}
