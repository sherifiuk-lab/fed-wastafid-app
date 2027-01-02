import { useQuery } from '@tanstack/react-query';
import { getAdminPrizes, type AdminPrize } from '@/api/prizes';

export const PRIZES_KEY = ['admin', 'prizes'] as const;

/** Something for the admin to decide: held, or an account that looks like the same person. */
export const needsCheck = (p: AdminPrize) =>
  p.status === 'review' ||
  (p.status === 'rejected' && !p.replaced) ||
  (!p.passed && p.links.length > 0 && (p.status === 'ready' || p.status === 'none'));
export const isReady = (p: AdminPrize) => p.status === 'ready' && !needsCheck(p);

/** How many prizes are held, for the number on the section's chip. */
export function usePrizesToReview(enabled: boolean): number {
  const q = useQuery({ queryKey: PRIZES_KEY, queryFn: getAdminPrizes, enabled, staleTime: 60_000 });
  return (q.data ?? []).filter((p) => p.status === 'review').length;
}
