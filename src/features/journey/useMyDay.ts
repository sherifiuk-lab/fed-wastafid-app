import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { getMyDay } from '@/api/day';
import { onDid } from '@/api/did';
import { useStreak } from '@/features/engagement/streak';
import { useSession } from '@/state/session';

export function useMyDay() {
  const phone = useSession((s) => s.account?.phone ?? '');
  // After today's check-in: the day itself counts.
  const checkedIn = useStreak((s) => s.days !== null);
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: ['my-day', phone],
    queryFn: () => getMyDay(phone),
    enabled: Boolean(phone) && checkedIn,
    staleTime: 60_000,
    retry: false,
  });
  useEffect(
    () =>
      onDid(() => {
        void queryClient.invalidateQueries({ queryKey: ['my-day'] });
      }),
    [queryClient],
  );
  return q;
}
