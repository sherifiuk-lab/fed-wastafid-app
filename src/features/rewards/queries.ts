import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { getDrawsOverview, getMyDraws } from '@/api/draws';
import { queryKeys } from '@/features/account/queries';
import { useSession } from '@/state/session';

export const drawKeys = {
  overview: (phone: string) => ['draws', phone] as const,
  mine: (phone: string) => ['my-draws', phone] as const,
};

/** All rewards with their round. Refreshes often while a countdown is due. */
export function useDrawsOverview(enabled = true) {
  const phone = useSession((s) => s.account?.phone ?? '');
  const update = useSession((s) => s.update);
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: drawKeys.overview(phone),
    queryFn: getDrawsOverview,
    enabled,
    staleTime: 10_000,
    refetchInterval: (q) => {
      const data = q.state.data;
      if (!data) return false;
      const now = Date.now() + data.clockOffset;
      const due = data.items.some(
        (i) => i.status === 'counting' && i.drawAt && Date.parse(i.drawAt) <= now,
      );
      // The live broadcast (useLiveUpdates) is the main signal; this is the fallback (and the
      // lazy draw runner).
      return due ? 5_000 : 30_000;
    },
  });
  const points = query.data?.points;
  useEffect(() => {
    if (phone && typeof points === 'number') {
      update({ points });
      queryClient.setQueryData(queryKeys.points(phone), points);
    }
  }, [phone, points, update, queryClient]);
  return query;
}

export function useMyDraws() {
  const phone = useSession((s) => s.account?.phone);
  return useQuery({
    queryKey: drawKeys.mine(phone ?? ''),
    queryFn: () => getMyDraws(phone ?? ''),
    enabled: Boolean(phone),
    staleTime: 15_000,
  });
}

/** Server time (device time + offset from the last overview), ticking every second. */
export function useServerNow(offset: number): number {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const tick = () => {
      setNow(Date.now() + offset);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => {
      window.clearInterval(id);
    };
  }, [offset]);
  return now;
}
