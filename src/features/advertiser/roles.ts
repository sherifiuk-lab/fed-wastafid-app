import { useQuery } from '@tanstack/react-query';
import { getMyRoles, type MemberRoles } from '@/api/advertisers';
import { queryKeys } from '@/features/account/queries';
import { useSession } from '@/state/session';

const NONE: MemberRoles = {
  advertiser: false,
  rewards: false,
  needsApproval: true,
  minRewardPoints: 5,
  coupons: false,
  categoryId: null,
  delegate: false,
};

/** What the admin allowed this member to do (publish ads, create rewards); refreshed live. */
export function useRoles(): MemberRoles {
  const phone = useSession((s) => s.account?.phone);
  const q = useQuery({
    queryKey: queryKeys.roles(phone ?? ''),
    queryFn: () => getMyRoles(phone ?? ''),
    enabled: Boolean(phone),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  return q.data ?? NONE;
}
