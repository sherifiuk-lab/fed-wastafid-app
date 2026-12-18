import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { shareItem } from '@/api/engagement';
import { Button } from '@/components/ui/Button';
import { toast } from '@/components/ui/toast';
import { usePersonalLink } from '@/features/account/queries';
import { useSourceOff } from '@/features/points/sources';
import { useSession } from '@/state/session';
import { openExternal, whatsAppShareUrl } from '@/lib/whatsapp';

/**
 * «شارك» on a coupon or a prize: opens WhatsApp with the item and the member's personal link.
 * The first share of each item pays the admin's `points_per_share`; later ones pay nothing.
 */
export function ShareItemButton({
  kind,
  id,
  message,
}: {
  kind: 'coupon' | 'reward';
  id: string;
  /** Builds the text from the personal link. */
  message: (link: string) => string;
}) {
  const { t } = useTranslation();
  const account = useSession((s) => s.account);
  const openAuth = useSession((s) => s.openAuth);
  const link = usePersonalLink();
  const sourceOff = useSourceOff();
  const award = useMutation({
    mutationFn: () => shareItem(account?.phone ?? '', kind, id),
    onSuccess: (r) => {
      if (sourceOff('share')) return;
      if (r.awarded > 0) toast(t('share.awarded', { count: r.awarded }));
    },
  });
  return (
    <Button
      onClick={() => {
        if (!account || !link) {
          openAuth({ mode: 'signup' });
          return;
        }
        openExternal(whatsAppShareUrl(message(link)));
        award.mutate();
      }}
    >
      {t('share.button')}
    </Button>
  );
}
