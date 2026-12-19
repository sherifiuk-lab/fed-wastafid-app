import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { getAdViews } from '@/api/advertisers';
import {
  adExtrasKey,
  getAdExtras,
  getAds,
  getCommunityStats,
  getHomeFaces,
  getRewardSummaries,
  getShareStats,
  withAdExtras,
} from '@/api/home';
import { queryKeys } from '@/features/account/queries';
import { useSession } from '@/state/session';

/**
 * The ads, shown as soon as the feed arrives. Advertiser photos and followed share links are
 * a second, later query (no waterfall before the first video can start downloading).
 */
export function useAds() {
  const feed = useQuery({
    queryKey: queryKeys.ads,
    queryFn: getAds,
    staleTime: 60_000,
    // The live broadcast (useLiveUpdates) tells the page soon after an ad changes; this is
    // only the safety net.
    refetchInterval: 300_000,
  });
  const key = feed.data ? adExtrasKey(feed.data) : '';
  const extras = useQuery({
    queryKey: [...queryKeys.ads, 'extras', key],
    queryFn: () => getAdExtras(feed.data ?? []),
    enabled: key !== '',
    staleTime: Infinity,
  });
  const data = useMemo(
    () => (feed.data ? withAdExtras(feed.data, extras.data) : undefined),
    [feed.data, extras.data],
  );
  return {
    data,
    isPending: feed.isPending,
    isSuccess: feed.isSuccess,
    dataUpdatedAt: feed.dataUpdatedAt,
  };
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
    staleTime: 60_000,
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
