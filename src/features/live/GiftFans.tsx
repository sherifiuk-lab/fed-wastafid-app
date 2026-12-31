import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { giftLiveFans } from '@/api/live';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { useMyCoupons } from './useMyCoupons';

const FIELD = 'h-12 w-full min-w-0 rounded-chip border border-line bg-surface px-4 text-base';
const CHIP =
  'h-11 flex-1 rounded-pill bg-chip px-3 text-sm font-bold whitespace-nowrap hover:bg-chip-hover aria-pressed:bg-primary aria-pressed:text-on-primary';

/** One of my coupons, free, to the first ones who tapped most. */
export function GiftFans({
  id,
  open,
  onClose,
  onDone,
}: {
  id: string;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone ?? '');
  const errorText = useErrorText();
  const { list, pending } = useMyCoupons(open);
  const [n, setN] = useState(3);
  const [coupon, setCoupon] = useState('');
  const chosen = coupon || (list[0]?.id ?? '');
  const send = useMutation({
    mutationFn: () => giftLiveFans(phone, id, chosen, n),
    onSuccess: (sent) => {
      toast(t('live.fanGiftDone', { n: formatCount(sent) }));
      onClose();
      onDone();
    },
    onError: (e) => {
      toastError(errorText(e));
    },
  });
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('live.fanGift')}
      description={t('live.fanGiftHint')}
    >
      {list.length === 0 ? (
        <p className="py-4 text-center text-sm text-sub">
          {pending ? t('common.loading') : t('live.couponNone')}
        </p>
      ) : (
        <div className="flex flex-col gap-3 pb-2">
          <select
            value={chosen}
            aria-label={t('live.goalCoupon')}
            onChange={(e) => {
              setCoupon(e.target.value);
            }}
            className={FIELD}
          >
            {list.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
          <div role="group" aria-label={t('live.fanGiftWho')} className="flex gap-1.5">
            {[1, 2, 3].map((x) => (
              <button
                key={x}
                type="button"
                aria-pressed={x === n}
                onClick={() => {
                  setN(x);
                }}
                className={CHIP}
              >
                {t('live.fanGiftN', { n: x })}
              </button>
            ))}
          </div>
          <Button
            size="lg"
            variant="primary"
            disabled={send.isPending}
            onClick={() => {
              send.mutate();
            }}
          >
            {t('live.fanGiftSend')}
          </Button>
        </div>
      )}
    </Sheet>
  );
}
