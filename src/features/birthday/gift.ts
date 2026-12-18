import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { claimBirthdayGift } from '@/api/birthday';
import { toast } from '@/components/ui/toast';
import { queryKeys } from '@/features/account/queries';
import { sourceIsOff } from '@/features/points/sources';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { birthdayKeys, useMyBirthday } from './queries';

const asked = new Set<string>();

/** On the birthday itself: ask for the gift of points once (the server decides if it is due). */
export function useBirthdayGift() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone);
  const { data } = useMyBirthday();
  const due = Boolean(data?.enabled && data.set && data.days_left === 0 && !data.gift_claimed);

  useEffect(() => {
    if (!phone || !due) return;
    const key = `${phone}:${new Date().toDateString()}`;
    if (asked.has(key)) return;
    asked.add(key);
    void claimBirthdayGift(phone)
      .then(async (r) => {
        if (!r.claimed || (await sourceIsOff(queryClient, 'birthday_gift'))) return;
        toast(t('birthday.giftToast', { points: formatCount(r.awarded ?? 0) }));
        void queryClient.invalidateQueries({ queryKey: queryKeys.points(phone) });
        void queryClient.invalidateQueries({ queryKey: birthdayKeys.mine(phone) });
      })
      .catch(() => {
        asked.delete(key);
      });
  }, [phone, due, queryClient, t]);
}
