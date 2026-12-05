import { useEffect, useState, type RefObject } from 'react';
import { create } from 'zustand';
import { recordAdView } from '@/api/advertisers';

/** Which card's video is playing in a list (only one at a time; the home strip waits for it). */
interface ListPlayer {
  id: string | null;
  claim: (id: string) => void;
  release: (id: string) => void;
}

export const useListPlayer = create<ListPlayer>()((set) => ({
  id: null,
  claim: (id) => {
    set((s) => (s.id === null ? { id } : s));
  },
  release: (id) => {
    set((s) => (s.id === id ? { id: null } : s));
  },
}));

/** True while at least `ratio` of the element is on screen. */
export function useOnScreen(ref: RefObject<HTMLElement | null>, ratio = 0.6): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setOn(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        setOn(Boolean(entry?.isIntersecting && entry.intersectionRatio >= ratio));
      },
      { threshold: [0, ratio, 1] },
    );
    io.observe(el);
    return () => {
      io.disconnect();
    };
  }, [ref, ratio]);
  return on;
}

const VIEW_AFTER_MS = 2000;

/** Same rule as the home strip: 2 s on screen = one view, in the same counter. */
export function useCountedView(adId: string, active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => {
      void recordAdView(adId).catch(() => undefined);
    }, VIEW_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [adId, active]);
}
