import {
  type InfiniteData,
  type QueryClient,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  getFollowSuggestions,
  getMemberPhoto,
  getMemberProfile,
  getMyFollows,
  type FollowList,
  type MemberProfile,
} from '@/api/follows';
import { queryKeys } from '@/features/account/queries';
import { useSession } from '@/state/session';

export const followKeys = {
  mine: (phone: string) => ['follows', phone] as const,
  suggestions: (phone: string) => ['follow-suggestions', phone] as const,
  profile: (phone: string, id: string) => ['member-profile', phone, id] as const,
};

export function useMemberProfile(id: string) {
  const phone = useSession((s) => s.account?.phone);
  return useQuery({
    queryKey: followKeys.profile(phone ?? '', id),
    queryFn: () => getMemberProfile(phone ?? '', id),
    enabled: Boolean(phone && id),
    staleTime: 30_000,
    retry: false,
  });
}

/**
 * A member's sharp photo for their page and the full-screen viewer; the list thumbnail until it
 * arrives. Fetched only there, so lists stay light. Keyed by the thumbnail, so a new photo refetches.
 */
export function useMemberPhoto(id: string, thumbnail: string): string {
  const q = useQuery({
    queryKey: ['member-photo', id, thumbnail.length, thumbnail.slice(-32)] as const,
    queryFn: () => getMemberPhoto(id),
    enabled: Boolean(id && thumbnail),
    staleTime: 10 * 60_000,
    retry: false,
  });
  return (thumbnail && q.data) || thumbnail;
}

export function useMyFollows() {
  const phone = useSession((s) => s.account?.phone);
  return useQuery({
    queryKey: followKeys.mine(phone ?? ''),
    queryFn: () => getMyFollows(phone ?? ''),
    enabled: Boolean(phone),
    staleTime: 60_000,
    retry: false,
  });
}

export function useFollowSuggestions() {
  const phone = useSession((s) => s.account?.phone);
  return useQuery({
    queryKey: followKeys.suggestions(phone ?? ''),
    queryFn: () => getFollowSuggestions(phone ?? ''),
    enabled: Boolean(phone),
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/**
 * Sets «following» on every cached copy of this member on the profile pages: the page itself
 * (and its followers count), its «شجرة» and its followers / following lists. Rows stay where
 * they are, so tapping «تابع» changes only that button, with no reload.
 */
export function patchFollowing(queryClient: QueryClient, ids: string[], following: boolean) {
  const set = new Set(ids);
  function card<T extends { id: string; following: boolean }>(c: T): T {
    return set.has(c.id) && c.following !== following ? { ...c, following } : c;
  }
  queryClient.setQueriesData<MemberProfile | InfiniteData<FollowList>>(
    { queryKey: ['member-profile'] },
    (old): MemberProfile | InfiniteData<FollowList> | undefined => {
      if (!old) return old;
      if ('pages' in old)
        return { ...old, pages: old.pages.map((pg) => ({ ...pg, items: pg.items.map(card) })) };
      const turned = set.has(old.id) && old.following !== following;
      const profile: MemberProfile = old;
      return {
        ...card(profile),
        followers_count: turned
          ? Math.max(0, profile.followers_count + (following ? 1 : -1))
          : profile.followers_count,
        tree: profile.tree.map(card),
      };
    },
  );
}

/** After any follow change: counts, lists, suggestions, the tree and the boards. */
export function useRefreshFollows() {
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  return useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: followKeys.mine(phone) }),
        queryClient.invalidateQueries({ queryKey: followKeys.suggestions(phone) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.tree(phone) }),
        queryClient.invalidateQueries({ queryKey: ['birthday-board'] }),
        // Profile pages and their lists are patched in place (patchFollowing); refetching the
        // open one would reload it and move rows, so they only refetch on the next visit.
        queryClient.invalidateQueries({ queryKey: ['member-profile'], refetchType: 'none' }),
        // Other lists that carry a follow button / «أصحاب» badge.
        queryClient.invalidateQueries({ queryKey: ['notifications', phone] }),
        queryClient.invalidateQueries({ queryKey: ['posts', 'people'] }),
        queryClient.invalidateQueries({ queryKey: ['follow-back', phone] }),
      ]).then(() => undefined),
    [queryClient, phone],
  );
}
