import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';
import { dailyCheckin } from '@/api/engagement';
import { toast } from '@/components/ui/toast';
import { queryKeys } from '@/features/account/queries';
import { sourceIsOff } from '@/features/points/sources';
import { useSession } from '@/state/session';

/** The one days-in-a-row streak: days the member opened the app (null until today's check-in
 * answered). «ميلادي» shows the same number. */
export const useStreak = create<{ days: number | null }>()(() => ({ days: null }));

const asked = new Set<string>();

/** First open of each day: check in once, show what it earned, refresh the balance. */
export function useDailyCheckin() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone);
  useEffect(() => {
    if (!phone) return;
    const key = `${phone}:${new Date().toDateString()}`;
    if (asked.has(key)) return;
    asked.add(key);
    void dailyCheckin(phone)
      .then(async (r) => {
        useStreak.setState({ days: r.streak });
        if (r.frozen) toast(t('streak.frozen', { days: r.streak }));
        if (r.awarded > 0 && !(await sourceIsOff(queryClient, 'checkin'))) {
          toast(
            r.bonus
              ? t('streak.bonus', { days: r.streak, points: r.awarded })
              : t('streak.awarded', { days: r.streak, points: r.awarded }),
          );
          void queryClient.invalidateQueries({ queryKey: queryKeys.points(phone) });
        }
      })
      .catch(() => {
        asked.delete(key);
      });
  }, [phone, queryClient, t]);
}
