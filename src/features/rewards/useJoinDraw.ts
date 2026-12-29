import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { joinDraw, type DrawsOverview } from '@/api/draws';
import { toast, toastError } from '@/components/ui/toast';
import { queryKeys } from '@/features/account/queries';
import { useErrorText } from '@/features/account/useErrorText';
import { useSession } from '@/state/session';
import { tap } from './celebrate';
import { drawKeys } from './queries';

/** draw_join, then show that draw (HANDOFF §3.5), unless joined from a broadcast (stay). */
export function useJoinDraw(stay = false) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const update = useSession((s) => s.update);
  return useMutation({
    mutationFn: (rewardId: string) => joinDraw(phone, rewardId),
    onSuccess: ({ points, item }) => {
      update({ points });
      queryClient.setQueryData(queryKeys.points(phone), points);
      queryClient.setQueryData<DrawsOverview>(drawKeys.overview(phone), (old) =>
        old
          ? {
              ...old,
              points,
              items: old.items.map((i) => (i.rewardId === item.rewardId ? item : i)),
            }
          : old,
      );
      void queryClient.invalidateQueries({ queryKey: ['draws'] });
      void queryClient.invalidateQueries({ queryKey: ['my-draws'] });
      tap();
      toast(t('rewards.confirm.joined'));
      if (!stay) void navigate(`/rewards/draw/${item.rewardId}`);
    },
    onError: (e) => {
      toastError(errorText(e));
    },
  });
}
