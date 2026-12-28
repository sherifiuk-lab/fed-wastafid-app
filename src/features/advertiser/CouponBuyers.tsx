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
 * With `deliverMany` (the admin), codes can also be ticked, or all of them, and handed over together.
 */
export function CouponBuyers({
  queryKey,
  load,
  deliver,
  deliverMany,
  onDelivered,
}: {
  queryKey: readonly unknown[];
  load: () => Promise<CouponBuyerRow[]>;
  deliver: (id: string) => Promise<void>;
  deliverMany?: (ids: string[]) => Promise<void>;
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
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [confirmingMany, setConfirmingMany] = useState(false);
  const handMany = useMutation({
    mutationFn: (ids: string[]) => deliverMany?.(ids) ?? Promise.resolve(),
    onSuccess: () => {
      toast(t('coupons.delivery.done'));
      setConfirmingMany(false);
      setTicked(new Set());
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
  const waitingIds = rows.filter((b) => !b.used_at).map((b) => b.id);
  const waiting = waitingIds.length;
  // Somebody else may have handed over a ticked code since.
  const chosen = waitingIds.filter((id) => ticked.has(id));
  const allChosen = chosen.length === waiting;
  return (
    <>
      <p className="pb-1 text-sm text-sub tabular-nums">
        {t('coupons.delivery.summary', {
          done: rows.length - waiting,
          waiting,
        })}
      </p>
      {deliverMany && waiting ? (
        <div className="flex min-h-tap flex-wrap items-center justify-between gap-2 border-b border-line py-1.5">
          <label className="flex min-h-tap items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              className="size-5 accent-ink"
              checked={allChosen}
              onChange={() => {
                setTicked(new Set(allChosen ? [] : waitingIds));
              }}
            />
            {t('coupons.delivery.selectAll')}
          </label>
          {chosen.length ? (
            <Button
              variant="primary"
              onClick={() => {
                setConfirmingMany(true);
              }}
            >
              {t(allChosen ? 'coupons.delivery.deliverAll' : 'coupons.delivery.deliverMany', {
                count: chosen.length,
              })}
            </Button>
          ) : null}
        </div>
      ) : null}
      <ul className="divide-y divide-line pb-2">
        {rows.map((b) => (
          <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
            {deliverMany && !b.used_at ? (
              <input
                type="checkbox"
                className="size-5 accent-ink"
                aria-label={t('coupons.delivery.select', { name: b.name, code: b.code })}
                checked={ticked.has(b.id)}
                onChange={() => {
                  const next = new Set(ticked);
                  if (!next.delete(b.id)) next.add(b.id);
                  setTicked(next);
                }}
              />
            ) : null}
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
      <ConfirmSheet
        open={confirmingMany}
        title={t('coupons.delivery.confirmManyTitle', { count: chosen.length })}
        body={t('coupons.delivery.confirmManyBody')}
        confirmLabel={t('coupons.delivery.deliver')}
        busy={handMany.isPending}
        onClose={() => {
          setConfirmingMany(false);
        }}
        onConfirm={() => {
          if (chosen.length) handMany.mutate(chosen);
        }}
      />
    </>
  );
}
