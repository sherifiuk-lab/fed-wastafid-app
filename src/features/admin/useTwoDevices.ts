import { useQuery } from '@tanstack/react-query';
import { getTwoDevices } from '@/api/devices';
import { useAdmin } from '@/state/admin';

export const TWO_DEVICES_KEY = ['admin', 'two-devices'] as const;

/** Also read by the «المستويات» chip, for its red number. */
export function useTwoDevices() {
  const isAdmin = useAdmin((s) => s.status === 'admin');
  return useQuery({
    queryKey: TWO_DEVICES_KEY,
    queryFn: getTwoDevices,
    enabled: isAdmin,
    staleTime: 60_000,
    retry: false,
  });
}
