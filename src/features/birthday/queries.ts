import { useQuery } from '@tanstack/react-query';
import {
  getBirthdayStats,
  getFriendsBirthdays,
  getMyBirthday,
  getPresenceBoard,
} from '@/api/birthday';
import { useSession } from '@/state/session';

export const birthdayKeys = {
  mine: (phone: string) => ['birthday', phone] as const,
  stats: (phone: string) => ['birthday-stats', phone] as const,
  board: (phone: string) => ['birthday-board', phone] as const,
  friends: (phone: string) => ['birthday-friends', phone] as const,
};

export function useMyBirthday() {
  const phone = useSession((s) => s.account?.phone);
  return useQuery({
    queryKey: birthdayKeys.mine(phone ?? ''),
    queryFn: () => getMyBirthday(phone ?? ''),
    enabled: Boolean(phone),
    staleTime: 5 * 60_000,
  });
}

export function useBirthdayStats(enabled: boolean) {
  const phone = useSession((s) => s.account?.phone);
  return useQuery({
    queryKey: birthdayKeys.stats(phone ?? ''),
    queryFn: () => getBirthdayStats(phone ?? ''),
    enabled: Boolean(phone) && enabled,
    staleTime: 5 * 60_000,
  });
}

export function usePresenceBoard(enabled: boolean) {
  const phone = useSession((s) => s.account?.phone);
  return useQuery({
    queryKey: birthdayKeys.board(phone ?? ''),
    queryFn: () => getPresenceBoard(phone ?? ''),
    enabled: Boolean(phone) && enabled,
    staleTime: 5 * 60_000,
  });
}

export function useFriendsBirthdays(enabled: boolean) {
  const phone = useSession((s) => s.account?.phone);
  return useQuery({
    queryKey: birthdayKeys.friends(phone ?? ''),
    queryFn: () => getFriendsBirthdays(phone ?? ''),
    enabled: Boolean(phone) && enabled,
    staleTime: 5 * 60_000,
  });
}
