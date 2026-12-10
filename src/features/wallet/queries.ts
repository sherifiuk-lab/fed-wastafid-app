import { useQuery } from '@tanstack/react-query';
import { getWallet } from '@/api/wallet';
import { useSession } from '@/state/session';

export const walletKey = (phone: string) => ['wallet', phone] as const;

export function useWallet() {
  const phone = useSession((s) => s.account?.phone);
  return useQuery({
    queryKey: walletKey(phone ?? ''),
    queryFn: () => getWallet(phone ?? ''),
    enabled: Boolean(phone),
    staleTime: 60_000,
    retry: false,
  });
}
