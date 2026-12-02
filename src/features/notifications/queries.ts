import { useQuery } from '@tanstack/react-query';
import { getMyNotifications } from '@/api/notifications';
import { useSession } from '@/state/session';

export const notificationKeys = { list: (phone: string) => ['notifications', phone] as const };

/** Member notifications; refreshed every minute, on push and when the app comes back to the front. */
export function useNotifications() {
  const phone = useSession((s) => s.account?.phone);
  return useQuery({
    queryKey: notificationKeys.list(phone ?? ''),
    queryFn: () => getMyNotifications(phone ?? ''),
    enabled: Boolean(phone),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
}
