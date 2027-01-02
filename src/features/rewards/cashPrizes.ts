import { useQuery } from '@tanstack/react-query';
import { getCashPrizes, type CashPrize } from '@/api/prizes';
import { useSession } from '@/state/session';

export const cashKey = (phone: string) => ['cash-prizes', phone] as const;

/** The member's prizes paid as money, and where each one stands. */
export function useCashPrizes() {
  const phone = useSession((s) => s.account?.phone ?? '');
  return useQuery({
    queryKey: cashKey(phone),
    queryFn: () => getCashPrizes(phone),
    enabled: Boolean(phone),
    staleTime: 15_000,
    retry: false,
  });
}

export const CASH_LOOK: Record<CashPrize['status'], { icon: string; border: string }> = {
  none: { icon: '🎁', border: 'border-gold' },
  sent: { icon: '⏳', border: 'border-line' },
  review: { icon: '🔎', border: 'border-gold' },
  paid: { icon: '✓', border: 'border-ok' },
  rejected: { icon: '✕', border: 'border-danger' },
};
