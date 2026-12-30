import { useEffect, useRef, useState } from 'react';
import { usePoints } from '@/features/account/queries';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';

/** My balance, and for a moment after it moves while the app is open: «+3» / «−5». */
export function useBalanceChange() {
  const points = usePoints();
  const phone = useSession((s) => s.account?.phone);
  const last = useRef<{ phone: string | undefined; points: number } | null>(null);
  const [change, setChange] = useState<{ delta: number; key: number } | null>(null);
  useEffect(() => {
    const prev = last.current;
    last.current = { phone, points };
    if (!prev || prev.phone !== phone || prev.points === points) return;
    setChange({ delta: points - prev.points, key: Date.now() });
    const id = window.setTimeout(() => {
      setChange(null);
    }, 2400);
    return () => {
      window.clearTimeout(id);
    };
  }, [points, phone]);
  return {
    points,
    /** Changes with every move, so that the glow plays again. */
    key: change?.key ?? 0,
    text: change
      ? change.delta > 0
        ? `+${formatCount(change.delta)}`
        : `−${formatCount(-change.delta)}`
      : null,
  };
}
