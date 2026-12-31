import { Clipboard } from '@capacitor/clipboard';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getCoupons, getMyCoupons, rateCoupon, redeemCoupon, type Coupon } from '@/api/engagement';
import { QrCode } from '@/components/QrCode';
import { Button } from '@/components/ui/Button';
import { SelectField } from '@/components/ui/Field';
import { FollowButton } from '@/features/engagement/FollowButton';
import { ShareItemButton } from '@/features/engagement/ShareItemButton';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { queryKeys } from '@/features/account/queries';
import { useErrorText } from '@/features/account/useErrorText';
import { formatCount } from '@/lib/format';
import { useRoles } from '@/features/advertiser/roles';
import { useAdvertiserSheets } from '@/features/advertiser/sheetsStore';
import { useSession } from '@/state/session';
import { formatDateTime } from './format';
import {
  COUPON_SORTS,
  couponsForGovernorate,
  hoursLeft,
  isLowStock,
  soldPercent,
  sortCoupons,
  type CouponSort,
} from './couponView';

const couponKeys = {
  feed: ['coupons'] as const,
  mine: (phone: string) => ['my-coupons', phone] as const,
};

/** The code to show at the shop: big text plus a QR. */
function CodeSheet({
  code,
  title,
  onClose,
}: {
  code: string | null;
  title: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const copy = async () => {
    if (!code) return;
    try {
      await Clipboard.write({ string: code });
      toast(t('rewards.prize.copied'));
    } catch {
      toastError(t('errors.copyFailed'));
    }
  };
  return (
    <Sheet
      open={code !== null}
      onOpenChange={(o) => !o && onClose()}
      title={title}
      description={t('coupons.showAtShop')}
    >
      {code ? (
        <div className="flex flex-col items-center gap-3 pb-2">
          <QrCode value={code} label={t('coupons.qrLabel', { code })} />
          <p
            dir="ltr"
            className="rounded-sheet bg-gold-soft px-4 py-3 font-mono text-2xl font-bold tracking-wider text-gold-ink select-all"
          >
            {code}
          </p>
          <Button block onClick={() => void copy()}>
            {t('rewards.prize.copy')}
          </Button>
        </div>
      ) : null}
    </Sheet>
  );
}

/** «الكوبونات»: buy a discount with points, then show its code (and QR) at the shop. */
export function CouponsTab({ balance }: { balance: number }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const account = useSession((s) => s.account);
  const openAuth = useSession((s) => s.openAuth);
  const phone = account?.phone ?? '';
  const roles = useRoles();
  const openSheet = useAdvertiserSheets((s) => s.open);
  const feed = useQuery({
    queryKey: couponKeys.feed,
    queryFn: getCoupons,
    refetchInterval: 60_000,
  });
  const mine = useQuery({
    queryKey: couponKeys.mine(phone),
    queryFn: () => getMyCoupons(phone),
    enabled: Boolean(phone),
  });
  const [buying, setBuying] = useState<Coupon | null>(null);
  const [shown, setShown] = useState<{ code: string; title: string } | null>(null);

  const buy = useMutation({
    mutationFn: (c: Coupon) => redeemCoupon(phone, c.id),
    onSuccess: (r, c) => {
      setBuying(null);
      setShown({ code: r.code, title: c.title });
      for (const key of [couponKeys.feed, couponKeys.mine(phone), queryKeys.points(phone)])
        void queryClient.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toastError(errorText(e)),
  });

  const [sort, setSort] = useState<CouponSort>('newest');
  const [advertiserFilter, setAdvertiserFilter] = useState('');
  const [now] = useState(() => Date.now());
  const rate = useMutation({
    mutationFn: (v: { id: string; good: boolean }) => rateCoupon(phone, v.id, v.good),
    onSuccess: () => {
      toast(t('coupons.rate.thanks'));
      void queryClient.invalidateQueries({ queryKey: couponKeys.mine(phone) });
    },
    onError: (e) => toastError(errorText(e)),
  });
  const visible = couponsForGovernorate(feed.data ?? [], account?.governorate ?? '');
  const advertisers = [
    ...new Map(
      visible.flatMap((c) => (c.advertiser ? [[c.advertiser.id, c.advertiser.name] as const] : [])),
    ),
  ];
  const coupons = sortCoupons(
    advertiserFilter ? visible.filter((c) => c.advertiser?.id === advertiserFilter) : visible,
    sort,
  );
  const myCoupons = mine.data ?? [];
  const copyCode = async (code: string) => {
    try {
      await Clipboard.write({ string: code });
      toast(t('rewards.prize.copied'));
    } catch {
      toastError(t('errors.copyFailed'));
    }
  };
  return (
    <div className="flex flex-col gap-4 ps-4 pe-4 py-4">
      {roles.delegate ? (
        <Button
          variant="primary"
          size="lg"
          onClick={() => {
            openSheet('deliver');
          }}
        >
          {t('advertiser.helpers.deliverTitle')}
        </Button>
      ) : null}
      {myCoupons.length ? (
        <section>
          <h2 className="mb-2 text-lg font-bold">{t('coupons.mine')}</h2>
          <ul className="divide-y divide-line">
            {myCoupons.map((c) => (
              <li key={c.code} className="flex flex-col gap-2 py-3">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{c.title}</p>
                    <p className="text-xs text-sub">{c.advertiser}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-chip px-2 py-0.5 text-xs font-semibold ${
                      c.used_at ? 'bg-chip text-ok' : 'bg-gold-soft text-gold-ink'
                    }`}
                  >
                    {c.used_at ? t('coupons.status.delivered') : t('coupons.status.waiting')}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <code
                    dir="ltr"
                    className="flex-1 rounded-chip bg-chip px-3 py-2 text-center font-mono text-lg font-bold tracking-wider select-all"
                  >
                    {c.code}
                  </code>
                  <Button onClick={() => void copyCode(c.code)}>{t('coupons.copy')}</Button>
                  <Button
                    disabled={Boolean(c.used_at)}
                    onClick={() => setShown({ code: c.code, title: c.title })}
                  >
                    {t('coupons.showCode')}
                  </Button>
                </div>
                {c.used_at ? (
                  <p className="flex flex-wrap items-center gap-2 text-xs text-sub">
                    {t('coupons.usedAt', { date: formatDateTime(c.used_at) })}
                    {c.rating !== null && c.rating !== 0 ? (
                      <span className="font-semibold">
                        {c.rating > 0 ? t('coupons.rate.goodDone') : t('coupons.rate.badDone')}
                      </span>
                    ) : c.id ? (
                      <>
                        <span>{t('coupons.rate.ask')}</span>
                        <Button
                          disabled={rate.isPending}
                          onClick={() => rate.mutate({ id: c.id, good: true })}
                        >
                          {t('coupons.rate.good')}
                        </Button>
                        <Button
                          disabled={rate.isPending}
                          onClick={() => rate.mutate({ id: c.id, good: false })}
                        >
                          {t('coupons.rate.bad')}
                        </Button>
                      </>
                    ) : null}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h2 className="mb-1 text-lg font-bold">{t('coupons.title')}</h2>
        <p className="mb-2 text-sm text-sub">{t('coupons.subtitle')}</p>
        {visible.length > 1 ? (
          <div className="mb-2 flex flex-col gap-2">
            <div
              role="group"
              aria-label={t('coupons.sort.label')}
              className="flex flex-wrap gap-1.5"
            >
              {COUPON_SORTS.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={sort === k}
                  onClick={() => setSort(k)}
                  className="h-8 rounded-pill bg-chip px-3 text-sm font-semibold aria-pressed:bg-primary aria-pressed:text-on-primary"
                >
                  {t(`coupons.sort.${k}`)}
                </button>
              ))}
            </div>
            {advertisers.length > 1 ? (
              <SelectField
                label={t('coupons.filterAdvertiser')}
                placeholder={t('coupons.allAdvertisers')}
                options={advertisers.map(([id, name]) => ({ value: id, label: name }))}
                value={advertiserFilter}
                onChange={(e) => setAdvertiserFilter(e.target.value)}
              />
            ) : null}
          </div>
        ) : null}
        {feed.isPending ? (
          <p className="py-6 text-center text-sm text-sub">{t('common.loading')}</p>
        ) : coupons.length === 0 ? (
          <p className="py-6 text-center text-sm text-sub">{t('coupons.empty')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {coupons.map((c) => {
              const short = account ? Math.max(0, c.points_cost - balance) : 0;
              return (
                <li key={c.id} className="flex flex-col gap-1.5 py-3">
                  <p className="font-bold">{c.title}</p>
                  {c.advertiser ? (
                    <Link
                      to={`/advertiser/${c.advertiser.id}`}
                      className="self-start text-sm font-semibold text-ink underline-offset-2 hover:underline"
                    >
                      {c.advertiser.name}
                      {c.advertiser.governorate ? ` · ${c.advertiser.governorate}` : ''}
                    </Link>
                  ) : null}
                  {c.description ? (
                    <p className="line-clamp-2 text-sm text-sub">{c.description}</p>
                  ) : null}
                  <p className="text-xs text-sub tabular-nums">
                    {t('coupons.leftOf', {
                      left: formatCount(c.remaining),
                      quantity: formatCount(c.quantity),
                    })}
                    {c.expires_at
                      ? ` • ${t('admin.ads.until', { date: formatDateTime(c.expires_at) })}`
                      : ''}
                  </p>
                  <div
                    role="progressbar"
                    aria-label={t('coupons.leftOf', {
                      left: formatCount(c.remaining),
                      quantity: formatCount(c.quantity),
                    })}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={soldPercent(c)}
                    className="h-1.5 overflow-hidden rounded-pill bg-chip"
                  >
                    <div
                      className="h-full rounded-pill bg-gold"
                      style={{ width: `${String(soldPercent(c))}%` }}
                    />
                  </div>
                  <p className="flex flex-wrap gap-1.5 text-xs font-semibold empty:hidden">
                    {isLowStock(c) ? (
                      <span className="rounded-chip bg-live-soft px-1.5 py-0.5 text-danger">
                        {t('coupons.lowStock')}
                      </span>
                    ) : null}
                    {hoursLeft(c, now) !== null ? (
                      <span className="rounded-chip bg-gold-soft px-1.5 py-0.5 text-gold-ink">
                        {t('coupons.endsIn', { hours: hoursLeft(c, now) })}
                      </span>
                    ) : null}
                    {c.governorate ? (
                      <span className="rounded-chip bg-chip px-1.5 py-0.5">
                        {t('coupons.onlyIn', { governorate: c.governorate })}
                      </span>
                    ) : null}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {c.mine ? (
                      <span className="text-sm font-semibold text-ok">{t('coupons.taken')}</span>
                    ) : c.remaining < 1 ? (
                      <span className="text-sm text-sub">{t('coupons.soldOut')}</span>
                    ) : !account ? (
                      <Button variant="primary" onClick={() => openAuth({ mode: 'signup' })}>
                        {t('coupons.join')}
                      </Button>
                    ) : short > 0 ? (
                      <Button disabled>{t('coupons.short', { count: short })}</Button>
                    ) : (
                      <Button variant="primary" onClick={() => setBuying(c)}>
                        {t('coupons.buy', { count: c.points_cost })}
                      </Button>
                    )}
                    {c.advertiser ? (
                      <FollowButton id={c.advertiser.id} label={t('coupons.followMe')} />
                    ) : null}
                    <ShareItemButton
                      kind="coupon"
                      id={c.id}
                      message={(url) =>
                        t('share.coupon', {
                          title: c.title,
                          by: c.advertiser ? ` من ${c.advertiser.name}` : '',
                          points: formatCount(c.points_cost),
                          url,
                        })
                      }
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Sheet
        open={buying !== null}
        onOpenChange={(o) => !o && setBuying(null)}
        title={buying?.title ?? ''}
        description={buying ? t('coupons.confirm', { count: buying.points_cost }) : undefined}
      >
        <div className="flex gap-2 pb-2">
          <Button size="lg" className="flex-1" onClick={() => setBuying(null)}>
            {t('common.cancel')}
          </Button>
          <Button
            size="lg"
            variant="primary"
            className="flex-1"
            disabled={buy.isPending}
            onClick={() => buying && buy.mutate(buying)}
          >
            {t('coupons.buyNow')}
          </Button>
        </div>
      </Sheet>
      <CodeSheet
        code={shown?.code ?? null}
        title={shown?.title ?? ''}
        onClose={() => setShown(null)}
      />
    </div>
  );
}
