import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { getMyCouponOffers } from '@/api/engagement';
import { useSession } from '@/state/session';

/** My coupons that can be given out now. */
export function useMyCoupons(enabled: boolean) {
  const phone = useSession((s) => s.account?.phone ?? '');
  const [now] = useState(() => Date.now());
  const q = useQuery({
    queryKey: ['live', 'offers', phone],
    queryFn: () => getMyCouponOffers(phone),
    enabled,
  });
  return {
    pending: q.isPending,
    list: (q.data ?? []).filter(
      (c) =>
        c.status === 'published' &&
        c.remaining > 0 &&
        (!c.expires_at || Date.parse(c.expires_at) > now),
    ),
  };
}
