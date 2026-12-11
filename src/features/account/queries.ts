import { Capacitor } from '@capacitor/core';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { getMyPoints, getMyTree, getPublicSettings } from '@/api/account';
import { buildPersonalLink, resolvePublicBase } from '@/lib/links';
import { useSession } from '@/state/session';

export const queryKeys = {
  settings: ['settings'] as const,
  points: (phone: string) => ['points', phone] as const,
  tree: (phone: string) => ['tree', phone] as const,
  ads: ['ads'] as const,
  rewards: ['rewards'] as const,
  shareStats: (phone: string) => ['share-stats', phone] as const,
  adViews: ['ad-views'] as const,
  communityStats: ['communityStats'] as const,
  homeFaces: (phone: string) => ['home-faces', phone] as const,
  roles: (phone: string) => ['roles', phone] as const,
};

export function usePublicSettings() {
  return useQuery({
    queryKey: queryKeys.settings,
    queryFn: getPublicSettings,
    staleTime: 10 * 60_000,
  });
}

/** Live balance; keeps the stored session in sync so the header shows it instantly next time. */
export function usePoints() {
  const account = useSession((s) => s.account);
  const update = useSession((s) => s.update);
  const query = useQuery({
    queryKey: queryKeys.points(account?.phone ?? ''),
    queryFn: () => getMyPoints(account?.phone ?? ''),
    enabled: Boolean(account),
    staleTime: 30_000,
    // Push and focus refresh it too; a minute is plenty (15 s cost the free plan its egress).
    refetchInterval: 60_000,
  });
  useEffect(() => {
    if (query.data !== undefined && query.data !== account?.points) update({ points: query.data });
  }, [query.data, account?.points, update]);
  return query.data ?? account?.points ?? 0;
}

export function useTree() {
  const phone = useSession((s) => s.account?.phone);
  return useQuery({
    queryKey: queryKeys.tree(phone ?? ''),
    queryFn: () => getMyTree(phone ?? ''),
    enabled: Boolean(phone),
    staleTime: 30_000,
    // Only on «شجرتي» (up to 118 KB per call); a new sign-up shows after at most 2 minutes.
    refetchInterval: 120_000,
  });
}

/** Public https base for shared links, or null when none is known yet. */
export function usePublicBase(): string | null {
  const { data } = usePublicSettings();
  return resolvePublicBase([
    data?.publicUrl,
    import.meta.env.VITE_PUBLIC_URL,
    Capacitor.isNativePlatform() ? null : window.location.href,
  ]);
}

/** The member's shareable link, or null when no public https base is known yet. */
export function usePersonalLink(adId?: string | null): string | null {
  const phone = useSession((s) => s.account?.phone);
  const base = usePublicBase();
  if (!phone || !base) return null;
  return buildPersonalLink(base, phone, adId);
}
