import { useEffect } from 'react';
import { create } from 'zustand';

/** Ads on screen right now (a playing slide, a tile at least 60 % visible). */
export const useAdWatch = create<{ ids: Record<string, true> }>()(() => ({ ids: {} }));

export const watchingAd = () => Object.keys(useAdWatch.getState().ids).length > 0;

/** Marks an ad as watched while `active`; the level tracker counts those seconds as ad time. */
export function useWatchingAd(id: string, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const key = `${id}-${Math.random().toString(36).slice(2)}`;
    useAdWatch.setState((s) => ({ ids: { ...s.ids, [key]: true } }));
    return () => {
      useAdWatch.setState((s) => ({
        ids: Object.fromEntries(Object.entries(s.ids).filter(([k]) => k !== key)),
      }));
    };
  }, [id, active]);
}
