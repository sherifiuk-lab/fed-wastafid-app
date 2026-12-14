import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import { useEffect, type RefObject } from 'react';
import { addPostViews, type FeedPage, type PostDetail } from '@/api/posts';

/**
 * «شاهدها»: a post counts a view every time at least half of it comes into view, again and
 * again. Views are kept on the device and sent about once a minute (and when the app goes to
 * the background); the answer updates the numbers on screen.
 */
export const FLUSH_MS = 60_000;
const pending = new Map<string, number>();
let sink: { phone: string; queryClient: QueryClient } | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

export function pendingViews(): Record<string, number> {
  return Object.fromEntries(pending);
}

export function countView(id: string): void {
  pending.set(id, (pending.get(id) ?? 0) + 1);
}

/** Puts fresh totals into every list and the open post. */
export function patchViews(queryClient: QueryClient, totals: Record<string, number>): void {
  const fix = <T extends { id: string; views: number }>(x: T): T =>
    totals[x.id] !== undefined ? { ...x, views: totals[x.id] ?? x.views } : x;
  queryClient.setQueriesData<InfiniteData<FeedPage>>({ queryKey: ['posts', 'feed'] }, (old) =>
    old
      ? {
          ...old,
          pages: old.pages.map((p) => ({ ...p, items: p.items.map(fix) })),
        }
      : old,
  );
  queryClient.setQueriesData<PostDetail>({ queryKey: ['posts', 'detail'] }, (old) =>
    old ? fix(old) : old,
  );
}

export async function flushViews(): Promise<void> {
  if (!sink || pending.size === 0) return;
  const { phone, queryClient } = sink;
  const batch = pendingViews();
  pending.clear();
  try {
    patchViews(queryClient, await addPostViews(phone, batch));
  } catch {
    // Offline or busy: these views are simply not counted.
  }
}

const onHidden = () => {
  if (document.visibilityState === 'hidden') void flushViews();
};

function start(phone: string, queryClient: QueryClient) {
  if (sink && sink.phone !== phone) pending.clear();
  sink = { phone, queryClient };
  if (timer) return;
  timer = setInterval(() => void flushViews(), FLUSH_MS);
  document.addEventListener('visibilitychange', onHidden);
}

/** Counts a view of the post each time `ref` comes (half) into view. Not for my own posts. */
export function useCountViews(
  ref: RefObject<HTMLElement | null>,
  id: string,
  phone: string,
  queryClient: QueryClient,
  skip: boolean,
): void {
  useEffect(() => {
    const el = ref.current;
    if (skip || !phone || !el || typeof IntersectionObserver === 'undefined') return;
    start(phone, queryClient);
    let inView = false;
    const io = new IntersectionObserver(
      ([e]) => {
        // Half of the post, or half the screen for a post taller than two screens.
        const now = Boolean(
          e &&
          (e.intersectionRatio >= 0.5 ||
            (e.rootBounds && e.intersectionRect.height >= e.rootBounds.height * 0.5)),
        );
        if (now && !inView) countView(id);
        inView = now;
      },
      { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5] },
    );
    io.observe(el);
    return () => {
      io.disconnect();
    };
  }, [ref, id, phone, queryClient, skip]);
}
