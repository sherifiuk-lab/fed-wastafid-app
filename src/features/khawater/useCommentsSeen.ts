import { useEffect, useState } from 'react';
import { storage } from '@/lib/storage';

const KEY = 'khawater:comments-seen';
/** Posts remembered on this phone; the oldest are forgotten. */
const KEEP = 200;
type Seen = [postId: string, newest: string][];

/**
 * «جديد» on comments: the time of the newest comment that was here when I last opened this post's
 * comments (null: first time, nothing is marked). Kept on this phone only.
 */
export function useCommentsSeen(postId: string, newest: string | null): string | null {
  const [before, setBefore] = useState<{ id: string; at: string | null } | null>(null);
  useEffect(() => {
    let live = true;
    void storage.get<Seen>(KEY).then((all) => {
      if (live) setBefore({ id: postId, at: all?.find(([id]) => id === postId)?.[1] ?? null });
    });
    return () => {
      live = false;
    };
  }, [postId]);

  const ready = before?.id === postId;
  useEffect(() => {
    if (!ready || !newest) return;
    void storage.get<Seen>(KEY).then((all) => {
      const others = (all ?? []).filter(([id]) => id !== postId);
      return storage.set(KEY, [[postId, newest], ...others].slice(0, KEEP));
    });
  }, [ready, newest, postId]);
  return ready ? before.at : null;
}
