import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  confirmCouponCode,
  deliverCoupon,
  getMyCouponBuyers,
  getMyCouponOffers,
  getMyCouponReport,
  submitCoupon,
  type CouponOffer,
} from '@/api/engagement';
import { Sheet } from '@/components/ui/Sheet';
import { CouponBuyers } from './CouponBuyers';
import { MyAdLinkPicker } from './AdLinkPicker';
import { GovernoratePicker } from './pickers';
import { useRoles } from './roles';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { toast } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { fromLocalInput, toLocalInput, weeksFromNow } from '@/features/admin/lib';
import { formatDateTime } from '@/features/rewards/format';
import { formatCount } from '@/lib/format';
import { digitsOnly } from '@/lib/phone';
import { useSession } from '@/state/session';
import { useAdvertiserSheets } from './sheetsStore';

const offersKey = (phone: string) => ['my-coupon-offers', phone] as const;
const toInt = (v: string) => Number.parseInt(digitsOnly(v), 10) || 0;

/** «انشر كوبون»: a discount members buy with points, limited in number and time. */
export function CouponForm() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const open = useAdvertiserSheets((s) => s.open);
  const [d, setD] = useState({
    title: '',
    description: '',
    points: '10',
    quantity: '20',
    expires: toLocalInput(weeksFromNow(2)),
    adId: '',
    governorate: '',
  });
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof d>) => {
    setD((x) => ({ ...x, ...patch }));
    setError(null);
  };
  const save = useMutation({
    mutationFn: () =>
      submitCoupon(phone, {
        title: d.title.trim(),
        description: d.description.trim(),
        points: toInt(d.points),
        quantity: toInt(d.quantity),
        expiresAt: fromLocalInput(d.expires) ?? '',
        adId: d.adId || null,
        governorate: d.governorate,
      }),
    onSuccess: (status) => {
      toast(status === 'pending' ? t('advertiser.coupon.sent') : t('advertiser.coupon.published'));
      void queryClient.invalidateQueries({ queryKey: offersKey(phone) });
      open('myOffers');
    },
    onError: (e) => setError(errorText(e)),
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-3 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!d.title.trim()) {
          setError(t('advertiser.coupon.noTitle'));
          return;
        }
        const expiresAt = fromLocalInput(d.expires);
        if (!expiresAt || Date.parse(expiresAt) <= Date.now()) {
          setError(t('advertiser.errors.noExpiry'));
          return;
        }
        save.mutate();
      }}
    >
      {error ? (
        <p
          role="alert"
          className="rounded-chip bg-gold-soft px-3 py-2 text-sm font-semibold text-gold-ink"
        >
          {error}
        </p>
      ) : null}
      <TextField
        label={t('advertiser.coupon.title')}
        maxLength={120}
        placeholder={t('advertiser.coupon.titleExample')}
        value={d.title}
        onChange={(e) => set({ title: e.target.value })}
      />
      <TextField
        label={t('advertiser.coupon.description')}
        value={d.description}
        onChange={(e) => set({ description: e.target.value })}
      />
      <div className="grid grid-cols-2 gap-2">
        <TextField
          label={t('advertiser.coupon.points')}
          inputMode="numeric"
          value={d.points}
          onChange={(e) => set({ points: e.target.value })}
        />
        <TextField
          label={t('advertiser.coupon.quantity')}
          inputMode="numeric"
          value={d.quantity}
          onChange={(e) => set({ quantity: e.target.value })}
        />
      </div>
      <TextField
        label={t('admin.ads.expires')}
        type="datetime-local"
        value={d.expires}
        onChange={(e) => set({ expires: e.target.value })}
      />
      <MyAdLinkPicker value={d.adId} onChange={(adId) => set({ adId })} />
      <GovernoratePicker value={d.governorate} onChange={(governorate) => set({ governorate })} />
      <Button type="submit" variant="primary" size="lg" block disabled={save.isPending}>
        {save.isPending ? t('common.saving') : t('advertiser.coupon.submit')}
      </Button>
    </form>
  );
}

/** The box where the advertiser (or a helper) types a customer's code to confirm delivery. */
export function ConfirmCodeForm({ onConfirmed }: { onConfirmed: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  const [code, setCode] = useState('');
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const confirm = useMutation({
    mutationFn: () => confirmCouponCode(phone, code),
    onSuccess: (r) => {
      setResult({
        ok: true,
        text: t('advertiser.coupon.confirmed', { title: r.title, name: r.member }),
      });
      setCode('');
      onConfirmed();
    },
    onError: (e) => setResult({ ok: false, text: errorText(e) }),
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-2 rounded-chip bg-chip p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.trim()) confirm.mutate();
      }}
    >
      <TextField
        label={t('advertiser.coupon.codeLabel')}
        dir="ltr"
        autoCapitalize="characters"
        placeholder="FW-XXXX-XXXX"
        value={code}
        onChange={(e) => {
          setCode(e.target.value.toUpperCase());
          setResult(null);
        }}
      />
      {result ? (
        <p
          role="status"
          className={result.ok ? 'text-sm font-semibold text-ok' : 'text-sm text-danger'}
        >
          {result.text}
        </p>
      ) : null}
      <Button type="submit" variant="primary" disabled={confirm.isPending || !code.trim()}>
        {t('advertiser.coupon.confirm')}
      </Button>
    </form>
  );
}

/** The advertiser's coupons with sales, and the box to confirm a customer's code. */
export function MyCouponOffers() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const open = useAdvertiserSheets((s) => s.open);
  const roles = useRoles();
  const [buyersOf, setBuyersOf] = useState<CouponOffer | null>(null);
  const q = useQuery({
    queryKey: offersKey(phone),
    queryFn: () => getMyCouponOffers(phone),
    enabled: Boolean(phone),
    refetchInterval: 15_000,
  });
  const report = useQuery({
    queryKey: ['my-coupon-report', phone],
    queryFn: () => getMyCouponReport(phone),
    enabled: Boolean(phone),
    refetchInterval: 30_000,
  });
  const reportOf = new Map((report.data ?? []).map((r) => [r.id, r]));
  const rows = q.data ?? [];
  return (
    <div className="flex flex-col gap-3 pb-2">
      <ConfirmCodeForm
        onConfirmed={() => {
          void queryClient.invalidateQueries({ queryKey: offersKey(phone) });
        }}
      />
      {roles.coupons ? (
        <Button onClick={() => open('coupon')} className="self-start">
          + {t('advertiser.coupon.new')}
        </Button>
      ) : null}
      {q.isPending ? (
        <p className="py-6 text-center text-sm text-sub">{t('common.loading')}</p>
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-sub">{t('advertiser.coupon.none')}</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((c) => (
            <li key={c.id} className="flex flex-col gap-1 py-3">
              <div className="flex items-start gap-2">
                <p className="min-w-0 flex-1 truncate font-bold">{c.title}</p>
                <span className="shrink-0 rounded-chip bg-chip px-2 py-0.5 text-xs font-semibold">
                  {t(`advertiser.status.${c.status}`)}
                </span>
              </div>
              <p className="text-xs text-sub tabular-nums">
                {t('advertiser.coupon.numbers', {
                  cost: formatCount(c.points_cost),
                  sold: formatCount(c.redeemed),
                  quantity: formatCount(c.quantity),
                  used: formatCount(c.used),
                })}
                {c.expires_at
                  ? ` • ${t('admin.ads.until', { date: formatDateTime(c.expires_at) })}`
                  : ''}
              </p>
              {reportOf.get(c.id)?.bought ? (
                <p className="text-xs text-sub tabular-nums">
                  {t('advertiser.coupon.report', {
                    bought: formatCount(reportOf.get(c.id)?.bought ?? 0),
                    delivered: formatCount(reportOf.get(c.id)?.delivered ?? 0),
                    good: formatCount(reportOf.get(c.id)?.good ?? 0),
                    bad: formatCount(reportOf.get(c.id)?.bad ?? 0),
                  })}
                  {reportOf.get(c.id)?.avg_minutes != null
                    ? ` • ${t('advertiser.coupon.avgTime', { minutes: formatCount(Math.round(reportOf.get(c.id)?.avg_minutes ?? 0)) })}`
                    : ''}
                </p>
              ) : null}
              {c.status === 'rejected' && c.review_note ? (
                <p className="text-sm text-danger">
                  {t('advertiser.reason', { note: c.review_note })}
                </p>
              ) : null}
              {c.redeemed > 0 ? (
                <Button className="self-start" onClick={() => setBuyersOf(c)}>
                  {t('admin.coupons.buyers', { count: formatCount(c.redeemed) })}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Sheet
        open={buyersOf !== null}
        onOpenChange={(o) => !o && setBuyersOf(null)}
        title={t('admin.coupons.buyersTitle', { title: buyersOf?.title ?? '' })}
      >
        {buyersOf ? (
          <CouponBuyers
            queryKey={['my-coupon-buyers', phone, buyersOf.id]}
            load={() => getMyCouponBuyers(phone, buyersOf.id)}
            deliver={(id) => deliverCoupon(phone, id)}
            onDelivered={() => {
              void queryClient.invalidateQueries({ queryKey: offersKey(phone) });
            }}
          />
        ) : null}
      </Sheet>
    </div>
  );
}
