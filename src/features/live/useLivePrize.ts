import { useEffect, useRef } from 'react';
import type { DrawItem } from '@/api/draws';
import type { LiveState } from '@/api/live';
import { cn } from '@/components/ui/cn';
import { useDrawsOverview, useServerNow } from '@/features/rewards/queries';
import { useSession } from '@/state/session';

export interface LivePrizeView {
  item: DrawItem;
  now: number;
  balance: number;
  /** Its draw falls inside this broadcast. */
  ready: boolean;
  /** The host put the draw on everyone's screen. */
  show: boolean;
}

/** The prize pinned to this broadcast, from the same data as «السحب». */
export function useLivePrize(state: LiveState | null): LivePrizeView | null {
  const prize = state?.status === 'live' ? state.prize : null;
  const query = useDrawsOverview(Boolean(prize));
  const { refetch } = query;
  const now = useServerNow(query.data?.clockOffset ?? 0);
  const points = useSession((s) => s.account?.points ?? 0);
  const item = query.data?.items.find((i) => i.rewardId === prize?.id);
  // Everyone waits for the same second: ask for the result then, not at the next round of asking.
  const due = item?.status === 'counting' ? Date.parse(item.drawAt ?? '') : 0;
  const offset = query.data?.clockOffset ?? 0;
  useEffect(() => {
    const wait = due - offset - Date.now();
    if (!due || wait <= 0) return;
    const timer = setTimeout(() => void refetch(), wait + 200 + Math.random() * 1000);
    return () => {
      clearTimeout(timer);
    };
  }, [due, offset, refetch]);
  // It got a time, or went on the screen: the numbers here may be half a minute old.
  const step = `${String(prize?.ready)} ${String(prize?.show)}`;
  const seen = useRef(step);
  useEffect(() => {
    if (seen.current === step) return;
    seen.current = step;
    if (prize) void refetch();
  }, [step, prize, refetch]);
  if (!prize || !item) return null;
  return {
    item,
    now,
    balance: query.data?.points ?? points,
    ready: prize.ready,
    show: prize.show && prize.ready,
  };
}

/** Where the video goes while the draw has the screen; above the comments when they are shown. */
export const pip = (chatShown: boolean) =>
  cn(
    'absolute z-10 aspect-[3/4] w-24 rounded-2xl border-2 border-white/70 bg-black object-cover shadow-lg',
    chatShown
      ? 'end-3 top-[calc(116px+env(safe-area-inset-top))]'
      : 'start-3 bottom-[calc(72px+env(safe-area-inset-bottom))]',
  );
