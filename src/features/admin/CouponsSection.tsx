import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  adminDeliverCoupon,
  adminDeliverCoupons,
  createCouponAdmin,
  deleteCouponAdmin,
  getCouponStats,
  getOwners,
  listAdsAdmin,
  newCouponRound,
  listCouponBuyers,
  listCouponsAdmin,
  reviewCoupon,
  stopCoupon,
  updateCouponAdmin,
  type CouponRow,
} from '@/api/admin';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { formatDateTime } from '@/features/rewards/format';
import { formatCount } from '@/lib/format';
import { digitsOnly } from '@/lib/phone';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { AdLinkPicker } from '@/features/advertiser/AdLinkPicker';
import { GovernoratePicker } from '@/features/advertiser/pickers';
import { CouponBuyers } from '@/features/advertiser/CouponBuyers';
import { fromLocalInput, toLocalInput, weeksFromNow } from './lib';
import { useAdminMutation } from './useAdminMutation';

const toInt = (v: string) => Number.parseInt(digitsOnly(v), 10) || 0;

/** New coupon, or edit one (`editing`). */
function CouponForm({
  editing,
  sold,
  onDone,
}: {
  editing: CouponRow | null;
  /** Buyers of the current round (they keep their codes). */
  sold: number;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const ads = useQuery({ queryKey: ['admin', 'ads'], queryFn: listAdsAdmin });
  const [d, setD] = useState(() =>
    editing
      ? {
          title: editing.title,
          description: editing.description,
          points: String(editing.points_cost),
          quantity: String(editing.quantity),
          expires: toLocalInput(editing.expires_at),
          adId: editing.ad_id ?? '',
          governorate: editing.governorate,
        }
      : {
          title: '',
          description: '',
          points: '10',
          quantity: '50',
          expires: toLocalInput(weeksFromNow(4)),
          adId: '',
          governorate: '',
        },
  );
  const [error, setError] = useState<string | undefined>();
  const save = useAdminMutation(
    () => {
      const input = {
        title: d.title.trim(),
        description: d.description.trim(),
        points_cost: toInt(d.points),
        quantity: toInt(d.quantity),
        expires_at: fromLocalInput(d.expires),
        ad_id: d.adId || null,
        governorate: d.governorate,
      };
      return editing ? updateCouponAdmin(editing, input, sold) : createCouponAdmin(input);
    },
    editing ? t('admin.coupons.updated') : t('admin.coupons.saved'),
  );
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
        if (toInt(d.points) < 1 || toInt(d.quantity) < 1) {
          setError(t('admin.coupons.badNumbers'));
          return;
        }
        if (toInt(d.quantity) < sold) {
          setError(t('admin.coupons.tooFew', { sold: formatCount(sold) }));
          return;
        }
        save.mutate(undefined, { onSuccess: onDone });
      }}
    >
      <TextField
        label={t('advertiser.coupon.title')}
        maxLength={120}
        error={error}
        value={d.title}
        onChange={(e) => {
          setD({ ...d, title: e.target.value });
          setError(undefined);
        }}
      />
      <TextField
        label={t('advertiser.coupon.description')}
        value={d.description}
        onChange={(e) => setD({ ...d, description: e.target.value })}
      />
      <div className="grid grid-cols-2 gap-2">
        <TextField
          label={t('advertiser.coupon.points')}
          inputMode="numeric"
          value={d.points}
          onChange={(e) => setD({ ...d, points: e.target.value })}
        />
        <TextField
          label={t('advertiser.coupon.quantity')}
          inputMode="numeric"
          value={d.quantity}
          onChange={(e) => setD({ ...d, quantity: e.target.value })}
        />
      </div>
      <TextField
        label={t('admin.ads.expires')}
        type="datetime-local"
        value={d.expires}
        onChange={(e) => setD({ ...d, expires: e.target.value })}
      />
      <AdLinkPicker ads={ads.data ?? []} value={d.adId} onChange={(adId) => setD({ ...d, adId })} />
      <GovernoratePicker
        value={d.governorate}
        onChange={(governorate) => setD({ ...d, governorate })}
      />
      <Button type="submit" variant="primary" size="lg" block disabled={save.isPending}>
        {save.isPending
          ? t('common.saving')
          : editing
            ? t('admin.coupons.update')
            : t('admin.coupons.save')}
      </Button>
    </form>
  );
}

/** Who bought a coupon (full numbers for the admin), with «تم التسليم». */
function Buyers({ coupon, round }: { coupon: CouponRow; round: number }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  return (
    <CouponBuyers
      queryKey={['admin', 'coupon-buyers', coupon.id, round]}
      load={async () => {
        const rows = await listCouponBuyers(coupon.id, round);
        const by = rows.flatMap((b) =>
          b.delivered_by && b.delivered_by !== 'admin' ? [b.delivered_by] : [],
        );
        const owners = await getOwners([...new Set([...rows.map((b) => b.phone), ...by])]);
        return rows.map((b) => ({
          id: b.id,
          name: owners[b.phone]?.name ?? '',
          phone: b.phone,
          code: b.code,
          created_at: b.created_at,
          used_at: b.used_at,
          delivered_by_name:
            b.delivered_by === 'admin'
              ? t('coupons.delivery.byAdmin')
              : b.delivered_by
                ? owners[b.delivered_by]?.name || b.delivered_by
                : null,
        }));
      }}
      deliver={adminDeliverCoupon}
      deliverMany={adminDeliverCoupons}
      onDelivered={() =>
        void queryClient.invalidateQueries({ queryKey: ['admin', 'coupon-stats'] })
      }
    />
  );
}

/** «جولة جديدة»: same coupon again with a new number and a new end date. */
function NewRoundForm({ coupon, onDone }: { coupon: CouponRow; onDone: () => void }) {
  const { t } = useTranslation();
  const [quantity, setQuantity] = useState(String(coupon.quantity));
  const [expires, setExpires] = useState(toLocalInput(weeksFromNow(4)));
  const [error, setError] = useState<string | undefined>();
  const start = useAdminMutation(
    () => newCouponRound(coupon.id, toInt(quantity), fromLocalInput(expires) ?? ''),
    t('admin.coupons.roundStarted'),
  );
  return (
    <form
      noValidate
      className="flex flex-col gap-3 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        const at = fromLocalInput(expires);
        if (toInt(quantity) < 1) {
          setError(t('admin.coupons.badNumbers'));
          return;
        }
        if (!at || Date.parse(at) <= Date.now()) {
          setError(t('advertiser.errors.noExpiry'));
          return;
        }
        start.mutate(undefined, { onSuccess: onDone });
      }}
    >
      <p className="text-sm text-sub">{t('admin.coupons.roundBody')}</p>
      <TextField
        label={t('advertiser.coupon.quantity')}
        inputMode="numeric"
        error={error}
        value={quantity}
        onChange={(e) => {
          setQuantity(e.target.value);
          setError(undefined);
        }}
      />
      <TextField
        label={t('admin.ads.expires')}
        type="datetime-local"
        value={expires}
        onChange={(e) => setExpires(e.target.value)}
      />
      <Button type="submit" variant="primary" size="lg" block disabled={start.isPending}>
        {t('admin.coupons.newRound')}
      </Button>
    </form>
  );
}

/** Coupons: the admin's own and advertisers' (approve / reject), with sales numbers. */
export function CouponsSection() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['admin', 'coupons'], queryFn: listCouponsAdmin });
  const stats = useQuery({ queryKey: ['admin', 'coupon-stats'], queryFn: getCouponStats });
  const rows = q.data ?? [];
  const ownerPhones = rows.flatMap((c) => (c.owner_phone ? [c.owner_phone] : []));
  const owners = useQuery({
    queryKey: ['admin', 'owners', ownerPhones],
    queryFn: () => getOwners(ownerPhones),
    enabled: ownerPhones.length > 0,
  });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<CouponRow | null>(null);
  const [deleting, setDeleting] = useState<CouponRow | null>(null);
  const [refund, setRefund] = useState(true);
  const [buyersOf, setBuyersOf] = useState<CouponRow | null>(null);
  const [stopping, setStopping] = useState<CouponRow | null>(null);
  const [roundOf, setRoundOf] = useState<CouponRow | null>(null);
  const remove = useAdminMutation(
    (v: { id: string; refund: boolean | undefined }) => deleteCouponAdmin(v.id, v.refund),
    t('admin.coupons.deleted'),
  );
  const [rejecting, setRejecting] = useState<CouponRow | null>(null);
  const [reason, setReason] = useState('');
  const review = useAdminMutation(
    (v: { id: string; approve: boolean; note?: string }) => reviewCoupon(v.id, v.approve, v.note),
    (v) => (v.approve ? t('admin.review.approved') : t('admin.review.rejected')),
  );
  const stop = useAdminMutation((id: string) => stopCoupon(id), t('admin.coupons.stopped'));
  const deletingWaiting = deleting ? (stats.data?.[deleting.id]?.pending_all ?? 0) : 0;
  const pending = rows.filter((c) => c.status === 'pending').length;

  return (
    <div className="ps-4 pe-4 py-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-base font-bold">{t('admin.coupons.title')}</h3>
        <Button variant="primary" onClick={() => setCreating(true)}>
          {t('admin.coupons.new')}
        </Button>
      </div>
      {pending ? (
        <p className="mb-2 rounded-chip bg-gold-soft px-3 py-2 text-sm font-semibold text-gold-ink">
          {t('admin.coupons.pending', { count: pending })}
        </p>
      ) : null}
      {rows.length ? (
        <ul className="divide-y divide-line">
          {rows.map((c) => {
            const owner = c.owner_phone ? owners.data?.[c.owner_phone] : undefined;
            const st = stats.data?.[c.id];
            const bought = st?.bought ?? 0;
            // Nobody still waits for their coupon (every round).
            const settled = st !== undefined && st.pending_all === 0;
            const canNewRound = settled && bought > 0 && c.status === 'published';
            return (
              <li key={c.id} className="flex flex-col gap-1 py-3">
                <p className="font-bold">{c.title}</p>
                <p className="text-xs text-sub">
                  {c.owner_phone ? (
                    <>
                      {t('admin.review.by', {
                        name: owner?.name ?? '',
                        governorate: owner?.governorate || '—',
                      })}{' '}
                      <bdi dir="ltr" className="tabular-nums">
                        {c.owner_phone}
                      </bdi>
                    </>
                  ) : (
                    t('admin.coupons.fromAdmin')
                  )}
                </p>
                <p className="text-xs text-sub tabular-nums">
                  {t('admin.coupons.numbers', {
                    cost: formatCount(c.points_cost),
                    left: formatCount(c.remaining),
                    quantity: formatCount(c.quantity),
                  })}
                  {c.expires_at
                    ? ` • ${t('admin.ads.until', { date: formatDateTime(c.expires_at) })}`
                    : ''}
                </p>
                {st && st.bought > 0 ? (
                  <p className="text-xs text-sub tabular-nums">
                    {t('advertiser.coupon.report', {
                      bought: formatCount(st.bought),
                      delivered: formatCount(st.delivered),
                      good: formatCount(st.good),
                      bad: formatCount(st.bad),
                    })}
                    {st.avg_minutes !== null
                      ? ` • ${t('advertiser.coupon.avgTime', { minutes: formatCount(Math.round(st.avg_minutes)) })}`
                      : ''}
                  </p>
                ) : null}
                {c.status !== 'published' ? (
                  <p className="text-xs font-semibold">
                    <span
                      className={
                        c.status === 'pending'
                          ? 'rounded-chip bg-gold-soft px-1.5 text-gold-ink'
                          : 'rounded-chip bg-live-soft px-1.5 text-danger'
                      }
                    >
                      {t(`advertiser.status.${c.status === 'pending' ? 'pending' : 'rejected'}`)}
                    </span>
                  </p>
                ) : null}
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {c.status !== 'published' ? (
                    <Button
                      variant="primary"
                      disabled={review.isPending}
                      onClick={() => review.mutate({ id: c.id, approve: true })}
                    >
                      {t('admin.review.approve')}
                    </Button>
                  ) : null}
                  {c.status === 'pending' ? (
                    <Button
                      variant="danger"
                      onClick={() => {
                        setReason('');
                        setRejecting(c);
                      }}
                    >
                      {t('admin.review.reject')}
                    </Button>
                  ) : null}
                  <Button onClick={() => setEditing(c)}>{t('admin.coupons.edit')}</Button>
                  {bought > 0 ? (
                    <Button onClick={() => setBuyersOf(c)}>
                      {t('admin.coupons.buyers', { count: formatCount(bought) })}
                    </Button>
                  ) : null}
                  {canNewRound ? (
                    <Button variant="primary" onClick={() => setRoundOf(c)}>
                      {t('admin.coupons.newRound')}
                    </Button>
                  ) : null}
                  {c.status === 'published' && c.remaining > 0 ? (
                    <Button onClick={() => setStopping(c)}>{t('admin.coupons.stop')}</Button>
                  ) : null}
                  {/* Always, once we know how many still wait: the admin is told before deleting. */}
                  {st ? (
                    <Button
                      variant="danger"
                      onClick={() => {
                        setRefund(true);
                        setDeleting(c);
                      }}
                    >
                      {t('admin.coupons.delete')}
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : q.isFetched ? (
        <p className="py-8 text-center text-sm text-sub">{t('admin.coupons.empty')}</p>
      ) : null}

      <Sheet open={creating} onOpenChange={setCreating} title={t('admin.coupons.new')}>
        {creating ? <CouponForm editing={null} sold={0} onDone={() => setCreating(false)} /> : null}
      </Sheet>
      <Sheet
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        title={t('admin.coupons.editTitle')}
      >
        {editing ? (
          <CouponForm
            key={editing.id}
            editing={editing}
            sold={stats.data?.[editing.id]?.bought ?? 0}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Sheet>
      <Sheet
        open={buyersOf !== null}
        onOpenChange={(o) => !o && setBuyersOf(null)}
        title={t('admin.coupons.buyersTitle', { title: buyersOf?.title ?? '' })}
      >
        {buyersOf ? (
          <Buyers coupon={buyersOf} round={stats.data?.[buyersOf.id]?.round ?? 1} />
        ) : null}
      </Sheet>
      <Sheet
        open={roundOf !== null}
        onOpenChange={(o) => !o && setRoundOf(null)}
        title={t('admin.coupons.roundTitle', { title: roundOf?.title ?? '' })}
      >
        {roundOf ? <NewRoundForm coupon={roundOf} onDone={() => setRoundOf(null)} /> : null}
      </Sheet>
      <ConfirmSheet
        open={stopping !== null}
        danger
        title={t('admin.coupons.stopTitle', { title: stopping?.title ?? '' })}
        body={t('admin.coupons.stopBody')}
        confirmLabel={t('admin.coupons.stop')}
        busy={stop.isPending}
        onClose={() => setStopping(null)}
        onConfirm={() => {
          if (stopping) stop.mutate(stopping.id, { onSuccess: () => setStopping(null) });
        }}
      />
      <ConfirmSheet
        open={deleting !== null}
        danger
        title={t('admin.coupons.deleteTitle', { title: deleting?.title ?? '' })}
        body={
          deletingWaiting
            ? t('admin.coupons.deleteWaiting', { count: formatCount(deletingWaiting) })
            : t('admin.coupons.deleteBody')
        }
        confirmLabel={t('admin.coupons.delete')}
        busy={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting)
            remove.mutate(
              { id: deleting.id, refund: deletingWaiting ? refund : undefined },
              { onSuccess: () => setDeleting(null) },
            );
        }}
      >
        {deletingWaiting ? (
          <label className="flex min-h-tap items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              className="size-5 accent-ink"
              checked={refund}
              onChange={(e) => setRefund(e.target.checked)}
            />
            {t('admin.coupons.refund')}
          </label>
        ) : null}
      </ConfirmSheet>
      <ConfirmSheet
        open={rejecting !== null}
        danger
        title={t('admin.review.rejectTitle', { title: rejecting?.title ?? '' })}
        body={t('admin.review.rejectBody')}
        confirmLabel={t('admin.review.reject')}
        busy={review.isPending}
        onClose={() => setRejecting(null)}
        onConfirm={() => {
          if (rejecting)
            review.mutate(
              { id: rejecting.id, approve: false, note: reason },
              { onSuccess: () => setRejecting(null) },
            );
        }}
      >
        <TextField
          label={t('admin.review.reason')}
          maxLength={200}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </ConfirmSheet>
    </div>
  );
}
