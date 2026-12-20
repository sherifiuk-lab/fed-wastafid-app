import { useQuery } from '@tanstack/react-query';
import { getBudgetBoard } from '@/api/budget';
import { getWallet } from '@/api/wallet';
import { useSession } from '@/state/session';

export const walletKey = (phone: string) => ['wallet', phone] as const;

export function useWallet() {
  const phone = useSession((s) => s.account?.phone);
  return useQuery({
    queryKey: walletKey(phone ?? ''),
    queryFn: () => getWallet(phone ?? ''),
    enabled: Boolean(phone),
    // Points change all day (posts, comments, check-ins): every visit shows today's count.
    staleTime: 60_000,
    refetchOnMount: 'always',
    retry: false,
  });
}

export const budgetKey = (phone: string) => ['budget', phone] as const;

/** «الميزانية»: the same numbers for every member; a minute old is fresh enough. */
export function useBudgetBoard() {
  const phone = useSession((s) => s.account?.phone);
  return useQuery({
    queryKey: budgetKey(phone ?? ''),
    queryFn: () => getBudgetBoard(phone ?? ''),
    enabled: Boolean(phone),
    staleTime: 60_000,
    retry: false,
  });
}
