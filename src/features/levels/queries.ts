import { useQuery } from '@tanstack/react-query';
import { getMyLevel } from '@/api/levels';
import { useSession } from '@/state/session';
import { levelKey } from './tracker';

export function useMyLevel() {
  const phone = useSession((s) => s.account?.phone);
  return useQuery({
    queryKey: levelKey(phone ?? ''),
    queryFn: () => getMyLevel(phone ?? ''),
    enabled: Boolean(phone),
    staleTime: 60_000,
    retry: false,
  });
}
