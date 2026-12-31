import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  FEED_PAGE,
  getDailyQuestion,
  getFeed,
  getPinnedPosts,
  getPostDetail,
  type FeedPage,
  type FeedScope,
  type Post,
  type PostDetail,
} from '@/api/posts';
import { useSession } from '@/state/session';

export const postKeys = {
  all: ['posts'] as const,
  feed: (phone: string, scope: FeedScope | `author:${string}`) =>
    ['posts', 'feed', phone, scope] as const,
  head: (phone: string) => ['posts', 'head', phone] as const,
  detail: (phone: string, id: string) => ['posts', 'detail', phone, id] as const,
  question: (phone: string) => ['posts', 'question', phone] as const,
  pinned: (phone: string) => ['posts', 'pinned', phone] as const,
};

/** «خواطر» pages: a scope (الكل / اللي بتابعهم / خواطري) or one member's posts. */
export function useFeed(target: { scope?: FeedScope; author?: string }) {
  const phone = useSession((s) => s.account?.phone ?? '');
  const key = target.author ? (`author:${target.author}` as const) : (target.scope ?? 'all');
  return useInfiniteQuery({
    queryKey: postKeys.feed(phone, key),
    queryFn: ({ pageParam }) =>
      getFeed(phone, {
        ...(target.author ? { author: target.author } : { scope: target.scope ?? 'all' }),
        ...(pageParam ? { before: pageParam } : {}),
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) =>
      last.items.length === FEED_PAGE ? last.items[last.items.length - 1]?.created_at : undefined,
    enabled: Boolean(phone),
    staleTime: 30_000,
    // Back from a long visit elsewhere: the same posts, so the same place.
    gcTime: 30 * 60_000,
  });
}

/** The admin's pinned posts, shown above «الكل». */
export function usePinnedPosts(enabled: boolean) {
  const phone = useSession((s) => s.account?.phone ?? '');
  return useQuery({
    queryKey: postKeys.pinned(phone),
    queryFn: () => getPinnedPosts(phone),
    enabled: enabled && Boolean(phone),
    staleTime: 60_000,
  });
}

/** The newest public posts, checked every minute for «↑ خواطر جديدة». */
export function useFeedHead(enabled: boolean) {
  const phone = useSession((s) => s.account?.phone ?? '');
  return useQuery({
    queryKey: postKeys.head(phone),
    queryFn: () => getFeed(phone, { scope: 'all' }),
    enabled: enabled && Boolean(phone),
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
}

export function usePostDetail(id: string) {
  const phone = useSession((s) => s.account?.phone ?? '');
  return useQuery({
    queryKey: postKeys.detail(phone, id),
    queryFn: () => getPostDetail(phone, id),
    enabled: Boolean(phone && id),
    retry: false,
  });
}

export function useDailyQuestion() {
  const phone = useSession((s) => s.account?.phone ?? '');
  return useQuery({
    queryKey: postKeys.question(phone),
    queryFn: () => getDailyQuestion(phone),
    enabled: Boolean(phone),
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/** Put the server's fresh copy of a post (or some of its fields) into every list and the open post. */
export function patchPost(queryClient: QueryClient, post: Pick<Post, 'id'> & Partial<Post>) {
  queryClient.setQueriesData<InfiniteData<FeedPage>>({ queryKey: ['posts', 'feed'] }, (old) =>
    old
      ? {
          ...old,
          pages: old.pages.map((p) => ({
            ...p,
            items: p.items.map((x) => (x.id === post.id ? { ...x, ...post } : x)),
          })),
        }
      : old,
  );
  queryClient.setQueriesData<Post[]>({ queryKey: ['posts', 'pinned'] }, (old) =>
    old?.map((x) => (x.id === post.id ? { ...x, ...post } : x)),
  );
  queryClient.setQueriesData<PostDetail>({ queryKey: ['posts', 'detail'] }, (old) =>
    old && old.id === post.id ? { ...old, ...post } : old,
  );
}

/** Drop a deleted post from every list. */
export function removePost(queryClient: QueryClient, id: string) {
  queryClient.setQueriesData<InfiniteData<FeedPage>>({ queryKey: ['posts', 'feed'] }, (old) =>
    old
      ? {
          ...old,
          pages: old.pages.map((p) => ({ ...p, items: p.items.filter((x) => x.id !== id) })),
        }
      : old,
  );
  queryClient.setQueriesData<Post[]>({ queryKey: ['posts', 'pinned'] }, (old) =>
    old?.filter((x) => x.id !== id),
  );
}

export function useRefreshPosts() {
  const queryClient = useQueryClient();
  return useCallback(
    () => queryClient.invalidateQueries({ queryKey: postKeys.all }),
    [queryClient],
  );
}
