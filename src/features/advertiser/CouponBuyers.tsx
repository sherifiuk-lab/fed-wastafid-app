import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CouponBuyerRow } from '@/api/engagement';
import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { formatDateTime } from '@/features/rewards/format';

/**
 * Who bought a coupon, with «تم التسليم» next to each code not handed over yet (after an
 * in-app confirmation: it can't be undone). Used by the admin and by the advertiser.
 */
export function CouponBuyers({
  queryKey,
  load,
  deliver,
  onDelivered,
}: {
  queryKey: readonly unknown[];
  load: () => Promise<CouponBuyerRow[]>;
  deliver: (id: string) => Promise<void>;
  onDelivered?: () => void;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey, queryFn: load, refetchInterval: 30_000 });
  const [handing, setHanding] = useState<CouponBuyerRow | null>(null);
  const hand = useMutation({
    mutationFn: (id: string) => deliver(id),
    onSuccess: () => {
      toast(t('coupons.delivery.done'));
      setHanding(null);
      void queryClient.invalidateQueries({ queryKey });
      onDelivered?.();
    },
    onError: (e) => {
      toastError(errorText(e));
    },
  });
  if (!q.isFetched)
    return <p className="py-6 text-center text-sm text-sub">{t('common.loading')}</p>;
  const rows = q.data ?? [];
  if (!rows.length) {
    return <p className="py-6 text-center text-sm text-sub">{t('admin.coupons.buyersEmpty')}</p>;
  }
  const waiting = rows.filter((b) => !b.used_at).length;
  return (
    <>
      <p className="pb-1 text-sm text-sub tabular-nums">
        {t('coupons.delivery.summary', {
          done: rows.length - waiting,
          waiting,
        })}
      </p>
      <ul className="divide-y divide-line pb-2">
        {rows.map((b) => (
          <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{b.name}</p>
              <p className="text-xs text-sub tabular-nums">
                <bdi dir="ltr">{b.phone}</bdi> • {formatDateTime(b.created_at)}
              </p>
              {b.used_at ? (
                <p className="text-xs font-semibold text-gold-ink tabular-nums">
                  {t('coupons.delivery.when', { date: formatDateTime(b.used_at) })}
                  {b.delivered_by_name
                    ? ` • ${t('coupons.delivery.by', { name: b.delivered_by_name })}`
                    : ''}
                </p>
              ) : null}
            </div>
            <code dir="ltr" className="rounded-chip bg-chip px-2 py-1 text-sm font-bold">
              {b.code}
            </code>
            {b.used_at ? (
              <span className="rounded-chip bg-gold-soft px-2 py-1 text-xs font-semibold text-gold-ink">
                {t('coupons.delivery.delivered')}
                {b.rating ? (b.rating > 0 ? ' 👍' : ' 👎') : ''}
              </span>
            ) : (
              <Button
                variant="primary"
                onClick={() => {
                  setHanding(b);
                }}
              >
                {t('coupons.delivery.deliver')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <ConfirmSheet
        open={handing !== null}
        title={t('coupons.delivery.confirmTitle', { code: handing?.code ?? '' })}
        body={t('coupons.delivery.confirmBody', { name: handing?.name ?? '' })}
        confirmLabel={t('coupons.delivery.deliver')}
        busy={hand.isPending}
        onClose={() => {
          setHanding(null);
        }}
        onConfirm={() => {
          if (handing) hand.mutate(handing.id);
        }}
      />
    </>
  );
}
