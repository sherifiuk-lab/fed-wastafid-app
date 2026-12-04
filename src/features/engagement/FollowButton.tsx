import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { followAdvertiser, getAdvertiserProfile } from '@/api/engagement';
import { Button } from '@/components/ui/Button';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { useSession } from '@/state/session';

/**
 * «تابع»: follow an advertiser from anywhere (a coupon, a notice). Shares the cache with the
 * advertiser's own page, so both always agree.
 */
export function FollowButton({ id, label }: { id: string; label?: string }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const account = useSession((s) => s.account);
  const openAuth = useSession((s) => s.openAuth);
  const key = ['advertiser', id];
  const q = useQuery({ queryKey: key, queryFn: () => getAdvertiserProfile(id), staleTime: 60_000 });
  const follow = useMutation({
    mutationFn: (on: boolean) => followAdvertiser(account?.phone ?? '', id, on),
    onSuccess: (_r, on) => {
      if (on) toast(t('advertiserPage.followToast'));
      void queryClient.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toastError(errorText(e)),
  });
  const following = q.data?.following ?? false;
  return (
    <Button
      variant={following ? 'secondary' : 'primary'}
      aria-pressed={following}
      disabled={follow.isPending || q.isPending}
      onClick={() => {
        if (!account) {
          openAuth({ mode: 'signup' });
          return;
        }
        follow.mutate(!following);
      }}
    >
      {following ? t('advertiserPage.following') : (label ?? t('advertiserPage.follow'))}
    </Button>
  );
}
