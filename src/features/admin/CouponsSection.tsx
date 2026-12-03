import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createCouponAdmin,
  deleteCouponAdmin,
  getOwners,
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
import { ConfirmSheet } from './ConfirmSheet';
import { fromLocalInput, toLocalInput, weeksFromNow } from './lib';
import { useAdminMutation } from './useAdminMutation';

const toInt = (v: string) => Number.parseInt(digitsOnly(v), 10) || 0;

/** New coupon, or edit one (`editing`). */
function CouponForm({ editing, onDone }: { editing: CouponRow | null; onDone: () => void }) {
  const { t } = useTranslation();
  const [d, setD] = useState(() =>
    editing
      ? {
          title: editing.title,
          description: editing.description,
          points: String(editing.points_cost),
          quantity: String(editing.quantity),
          expires: toLocalInput(editing.expires_at),
        }
      : {
          title: '',
          description: '',
          points: '10',
          quantity: '50',
          expires: toLocalInput(weeksFromNow(4)),
        },
  );
  const sold = editing ? editing.quantity - editing.remaining : 0;
  const [error, setError] = useState<string | undefined>();
  const save = useAdminMutation(
    () => {
      const input = {
        title: d.title.trim(),
        description: d.description.trim(),
        points_cost: toInt(d.points),
        quantity: toInt(d.quantity),
        expires_at: fromLocalInput(d.expires),
      };
      return editing ? updateCouponAdmin(editing, input) : createCouponAdmin(input);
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

/** Who bought a coupon: name, number, code, used at the shop or not. */
function Buyers({ coupon }: { coupon: CouponRow }) {
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: ['admin', 'coupon-buyers', coupon.id],
    queryFn: () => listCouponBuyers(coupon.id),
  });
  const phones = (q.data ?? []).map((b) => b.phone);
  const owners = useQuery({
    queryKey: ['admin', 'owners', phones],
    queryFn: () => getOwners(phones),
    enabled: phones.length > 0,
  });
  if (!q.isFetched) return null;
  if (!q.data?.length) {
    return <p className="py-6 text-center text-sm text-sub">{t('admin.coupons.buyersEmpty')}</p>;
  }
  return (
    <ul className="divide-y divide-line pb-2">
      {q.data.map((b) => (
        <li key={b.id} className="flex items-center gap-3 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{owners.data?.[b.phone]?.name ?? ''}</p>
            <p className="text-xs text-sub tabular-nums">
              <bdi dir="ltr">{b.phone}</bdi> • {formatDateTime(b.created_at)}
            </p>
          </div>
          <code dir="ltr" className="rounded-chip bg-chip px-2 py-1 text-sm font-bold">
            {b.code}
          </code>
          <span
            className={
              b.used_at
                ? 'rounded-chip bg-gold-soft px-1.5 text-xs font-semibold text-gold-ink'
                : 'text-xs text-sub'
            }
          >
            {b.used_at ? t('admin.coupons.used') : t('admin.coupons.notUsed')}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Coupons: the admin's own and advertisers' (approve / reject), with sales numbers. */
export function CouponsSection() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['admin', 'coupons'], queryFn: listCouponsAdmin });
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
  const [buyersOf, setBuyersOf] = useState<CouponRow | null>(null);
  const remove = useAdminMutation(
    (id: string) => deleteCouponAdmin(id),
    t('admin.coupons.deleted'),
  );
  const [rejecting, setRejecting] = useState<CouponRow | null>(null);
  const [reason, setReason] = useState('');
  const review = useAdminMutation(
    (v: { id: string; approve: boolean; note?: string }) => reviewCoupon(v.id, v.approve, v.note),
    (v) => (v.approve ? t('admin.review.approved') : t('admin.review.rejected')),
  );
  const stop = useAdminMutation((id: string) => stopCoupon(id), t('admin.coupons.stopped'));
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
                  {c.quantity > c.remaining ? (
                    <Button onClick={() => setBuyersOf(c)}>
                      {t('admin.coupons.buyers', { count: formatCount(c.quantity - c.remaining) })}
                    </Button>
                  ) : null}
                  {c.status === 'published' && c.remaining > 0 ? (
                    <Button onClick={() => stop.mutate(c.id)}>{t('admin.coupons.stop')}</Button>
                  ) : null}
                  {/* Once someone bought it, deleting would take their codes: stop it instead. */}
                  {c.remaining === c.quantity ? (
                    <Button variant="danger" onClick={() => setDeleting(c)}>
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
        {creating ? <CouponForm editing={null} onDone={() => setCreating(false)} /> : null}
      </Sheet>
      <Sheet
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        title={t('admin.coupons.editTitle')}
      >
        {editing ? (
          <CouponForm key={editing.id} editing={editing} onDone={() => setEditing(null)} />
        ) : null}
      </Sheet>
      <Sheet
        open={buyersOf !== null}
        onOpenChange={(o) => !o && setBuyersOf(null)}
        title={t('admin.coupons.buyersTitle', { title: buyersOf?.title ?? '' })}
      >
        {buyersOf ? <Buyers coupon={buyersOf} /> : null}
      </Sheet>
      <ConfirmSheet
        open={deleting !== null}
        danger
        title={t('admin.coupons.deleteTitle', { title: deleting?.title ?? '' })}
        body={t('admin.coupons.deleteBody')}
        confirmLabel={t('admin.coupons.delete')}
        busy={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) });
        }}
      />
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
