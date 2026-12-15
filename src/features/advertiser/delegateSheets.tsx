import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  addHelper,
  getDelegateCoupons,
  getMyHelpers,
  removeHelper,
  type DelegateCoupon,
} from '@/api/delegates';
import { deliverCoupon, getMyCouponBuyers } from '@/api/engagement';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { formatCount } from '@/lib/format';
import { normalizeEgyptianPhone } from '@/lib/phone';
import { useSession } from '@/state/session';
import { CouponBuyers } from './CouponBuyers';
import { CouponScanPanel } from './CouponScan';

const helpersKey = (phone: string) => ['my-helpers', phone] as const;
const deliverKey = (phone: string) => ['delegate-coupons', phone] as const;

/** «مساعدينك»: registered members the advertiser lets confirm delivery of their coupons. */
export function HelpersSheetBody() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const [target, setTarget] = useState('');
  const [error, setError] = useState<string | undefined>();
  const q = useQuery({
    queryKey: helpersKey(phone),
    queryFn: () => getMyHelpers(phone),
    enabled: Boolean(phone),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: helpersKey(phone) });
  const add = useMutation({
    mutationFn: (p: string) => addHelper(phone, p),
    onSuccess: () => {
      setTarget('');
      toast(t('advertiser.helpers.added'));
      void refresh();
    },
    onError: (e) => setError(errorText(e)),
  });
  const remove = useMutation({
    mutationFn: (p: string) => removeHelper(phone, p),
    onSuccess: () => {
      toast(t('advertiser.helpers.removed'));
      void refresh();
    },
    onError: (e) => toastError(errorText(e)),
  });
  const rows = q.data ?? [];
  return (
    <div className="flex flex-col gap-3 pb-2">
      <p className="text-sm text-sub">{t('advertiser.helpers.hint')}</p>
      <form
        noValidate
        className="flex flex-col gap-2 rounded-chip bg-chip p-3"
        onSubmit={(e) => {
          e.preventDefault();
          const p = normalizeEgyptianPhone(target);
          if (!p) {
            setError(t('advertiser.helpers.badNumber'));
            return;
          }
          setError(undefined);
          add.mutate(p);
        }}
      >
        <TextField
          label={t('advertiser.helpers.number')}
          dir="ltr"
          inputMode="tel"
          placeholder="01XXXXXXXXX"
          value={target}
          error={error}
          onChange={(e) => {
            setTarget(e.target.value);
            setError(undefined);
          }}
        />
        <Button type="submit" variant="primary" disabled={add.isPending || !target.trim()}>
          {t('advertiser.helpers.add')}
        </Button>
      </form>
      {rows.length ? (
        <ul className="divide-y divide-line">
          {rows.map((h) => (
            <li key={h.phone} className="flex items-center gap-2 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{h.name}</p>
                <p className="text-xs text-sub tabular-nums">
                  <bdi dir="ltr">{h.phone}</bdi>
                </p>
              </div>
              <Button disabled={remove.isPending} onClick={() => remove.mutate(h.phone)}>
                {t('advertiser.helpers.remove')}
              </Button>
            </li>
          ))}
        </ul>
      ) : q.isFetched ? (
        <p className="py-4 text-center text-sm text-sub">{t('advertiser.helpers.none')}</p>
      ) : null}
    </div>
  );
}

/** «تسليم الكوبونات» for a helper: scan or type a code, or hand over from the buyers list. */
export function DeliverSheetBody() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const [buyersOf, setBuyersOf] = useState<DelegateCoupon | null>(null);
  const q = useQuery({
    queryKey: deliverKey(phone),
    queryFn: () => getDelegateCoupons(phone),
    enabled: Boolean(phone),
    refetchInterval: 15_000,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: deliverKey(phone) });
  const rows = q.data ?? [];
  return (
    <div className="flex flex-col gap-3 pb-2">
      <CouponScanPanel onDelivered={() => void refresh()} />
      {rows.length ? (
        <ul className="divide-y divide-line">
          {rows.map((c) => (
            <li key={c.id} className="flex flex-col gap-1 py-3">
              <p className="font-bold">{c.title}</p>
              <p className="text-xs text-sub tabular-nums">
                {c.advertiser ? `${c.advertiser} • ` : ''}
                {t('advertiser.helpers.counts', {
                  bought: formatCount(c.redeemed),
                  used: formatCount(c.used),
                })}
              </p>
              <Button className="self-start" onClick={() => setBuyersOf(c)}>
                {t('admin.coupons.buyers', { count: formatCount(c.redeemed) })}
              </Button>
            </li>
          ))}
        </ul>
      ) : q.isFetched ? (
        <p className="py-4 text-center text-sm text-sub">{t('advertiser.helpers.noCoupons')}</p>
      ) : null}
      <Sheet
        open={buyersOf !== null}
        onOpenChange={(o) => !o && setBuyersOf(null)}
        title={t('admin.coupons.buyersTitle', { title: buyersOf?.title ?? '' })}
      >
        {buyersOf ? (
          <CouponBuyers
            queryKey={['delegate-buyers', phone, buyersOf.id]}
            load={() => getMyCouponBuyers(phone, buyersOf.id)}
            deliver={(id) => deliverCoupon(phone, id)}
            onDelivered={() => void refresh()}
          />
        ) : null}
      </Sheet>
    </div>
  );
}
