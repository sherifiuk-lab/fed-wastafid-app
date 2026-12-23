import { createContext, useContext } from 'react';
import type { Post } from '@/api/posts';
import { isTall } from './photo';

/**
 * The reels of the list a reel was opened from (the feed, a member's page), in its order, so
 * the full-screen viewer can go on to the next one with a swipe up, and load more at the end.
 */
export interface ReelsList {
  posts: Post[];
  hasMore: boolean;
  more: () => void;
}

export const ReelsListContext = createContext<ReelsList | null>(null);

export function useReelsList(): ReelsList | null {
  return useContext(ReelsListContext);
}

/** The posts that are reels, in order: tall videos only, no pictures and no wide videos. */
export function reelsOf(posts: Post[]): Post[] {
  const seen = new Set<string>();
  return posts.filter((p) => {
    if (p.reel?.type !== 'video' || !isTall(p.image_w, p.image_h) || seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  });
}
