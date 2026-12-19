import { useQuery, type QueryClient } from '@tanstack/react-query';
import { getStories, type StoryCard } from '@/api/stories';
import { useSession } from '@/state/session';

export const storyKeys = {
  all: ['stories'] as const,
  row: (phone: string) => ['stories', 'row', phone] as const,
  viewers: (phone: string, id: string) => ['stories', 'viewers', phone, id] as const,
};

/** The «حالات» row; refreshed every 2 minutes while «خواطر» is open. */
export function useStories(enabled: boolean) {
  const phone = useSession((s) => s.account?.phone ?? '');
  return useQuery({
    queryKey: storyKeys.row(phone),
    queryFn: () => getStories(phone),
    enabled: enabled && Boolean(phone),
    staleTime: 60_000,
    refetchInterval: 120_000,
    refetchIntervalInBackground: false,
  });
}

/** «شافها» right away on this phone, before the server answers. */
export function markSeenLocally(qc: QueryClient, phone: string, id: string): void {
  qc.setQueryData<StoryCard[]>(storyKeys.row(phone), (cards) =>
    cards?.map((c) => {
      if (!c.items.some((i) => i.id === id)) return c;
      const items = c.items.map((i) => (i.id === id ? { ...i, seen: true } : i));
      return { ...c, items, all_seen: items.every((i) => i.seen) };
    }),
  );
}

/** Takes one story out of the row (deleted or reported). */
export function dropLocally(qc: QueryClient, phone: string, id: string): void {
  qc.setQueryData<StoryCard[]>(storyKeys.row(phone), (cards) =>
    cards
      ?.map((c) => ({ ...c, items: c.items.filter((i) => i.id !== id) }))
      .filter((c) => c.items.length > 0),
  );
}

/** Where a member's stories start: the first one they haven't seen yet. */
export function firstUnseen(card: StoryCard): number {
  const i = card.items.findIndex((x) => !x.seen);
  return i < 0 ? 0 : i;
}
