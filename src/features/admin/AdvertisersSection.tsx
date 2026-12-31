import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createCategory,
  deleteCategory,
  listAdvertiserRequests,
  listCategoriesAdmin,
  reviewAdvertiserRequest,
  updateCategory,
  type AdvertiserRequestRow,
  type CategoryRow,
} from '@/api/admin';
import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { formatDateTime } from '@/features/rewards/format';
import { openExternal, whatsAppChatUrl } from '@/lib/whatsapp';
import { CATEGORY_COLORS } from './categoryColors';
import { AdvertisersList } from './AdvertisersList';
import { reorder } from './lib';
import { useAdminMutation } from './useAdminMutation';

const chip = (status: string) =>
  status === 'pending'
    ? 'rounded-chip bg-gold-soft px-1.5 text-gold-ink'
    : status === 'approved'
      ? 'rounded-chip bg-chip px-1.5 text-ok'
      : 'rounded-chip bg-live-soft px-1.5 text-danger';

/** Requests to become an advertiser: approve (the member becomes an advertiser) or reject. */
function Requests({ categories }: { categories: readonly CategoryRow[] }) {
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: ['admin', 'advertiser-requests'],
    queryFn: listAdvertiserRequests,
    refetchInterval: 60_000,
  });
  const [rejecting, setRejecting] = useState<AdvertiserRequestRow | null>(null);
  const [approving, setApproving] = useState<AdvertiserRequestRow | null>(null);
  const [reason, setReason] = useState('');
  const review = useAdminMutation(
    (v: { id: string; approve: boolean; note?: string }) =>
      reviewAdvertiserRequest(v.id, v.approve, v.note),
    (v) => (v.approve ? t('admin.advertisers.approved') : t('admin.review.rejected')),
  );
  const rows = [...(q.data ?? [])].sort(
    (a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'),
  );
  const nameOf = (r: AdvertiserRequestRow) =>
    r.new_category
      ? `${r.new_category} (${t('admin.advertisers.newCategory')})`
      : (categories.find((c) => c.id === r.category_id)?.name ?? '—');
  const pending = rows.filter((r) => r.status === 'pending').length;

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-base font-bold">{t('admin.advertisers.requests')}</h3>
      {pending ? (
        <p className="rounded-chip bg-gold-soft px-3 py-2 text-sm font-semibold text-gold-ink">
          {t('admin.advertisers.pending', { count: pending })}
        </p>
      ) : null}
      {rows.length ? (
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-col gap-1 py-3">
              <p className="font-bold">
                {r.name}{' '}
                <span className={`text-xs font-semibold ${chip(r.status)}`}>
                  {t(`admin.advertisers.status.${r.status as 'pending' | 'approved' | 'rejected'}`)}
                </span>
              </p>
              <p className="text-xs text-sub tabular-nums">
                {t('admin.advertisers.account')} <bdi dir="ltr">{r.phone}</bdi> •{' '}
                {t('admin.advertisers.contact')} <bdi dir="ltr">{r.contact_phone}</bdi>
              </p>
              <p className="text-xs text-sub">
                {t('admin.advertisers.category', { name: nameOf(r) })} •{' '}
                {formatDateTime(r.created_at)}
              </p>
              {r.status === 'rejected' && r.review_note ? (
                <p className="text-xs text-danger">
                  {t('advertiser.reason', { note: r.review_note })}
                </p>
              ) : null}
              <div className="mt-1 flex flex-wrap gap-1.5">
                {r.status === 'pending' ? (
                  <>
                    <Button variant="primary" onClick={() => setApproving(r)}>
                      {t('admin.advertisers.approve')}
                    </Button>
                    <Button
                      variant="danger"
                      onClick={() => {
                        setReason('');
                        setRejecting(r);
                      }}
                    >
                      {t('admin.review.reject')}
                    </Button>
                  </>
                ) : null}
                <Button
                  variant="wa"
                  onClick={() => openExternal(whatsAppChatUrl(r.contact_phone, ''))}
                >
                  {t('admin.registered.actions.whatsapp')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : q.isFetched ? (
        <p className="py-6 text-center text-sm text-sub">{t('admin.advertisers.empty')}</p>
      ) : null}
      <ConfirmSheet
        open={approving !== null}
        title={t('admin.advertisers.approveTitle', { name: approving?.name ?? '' })}
        body={t('admin.advertisers.approveBody')}
        confirmLabel={t('admin.advertisers.approve')}
        busy={review.isPending}
        onClose={() => setApproving(null)}
        onConfirm={() => {
          if (approving)
            review.mutate(
              { id: approving.id, approve: true },
              { onSuccess: () => setApproving(null) },
            );
        }}
      />
      <ConfirmSheet
        open={rejecting !== null}
        danger
        title={t('admin.review.rejectTitle', { title: rejecting?.name ?? '' })}
        body={t('admin.advertisers.rejectBody')}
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
    </section>
  );
}

/** Name and colour of a new or edited category. */
function CategoryForm({
  editing,
  nextSort,
  onDone,
}: {
  editing: CategoryRow | null;
  nextSort: number;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(editing?.name ?? '');
  const [color, setColor] = useState<string>(editing?.color ?? CATEGORY_COLORS[0]);
  const [error, setError] = useState<string | undefined>();
  const save = useAdminMutation(
    () =>
      editing
        ? updateCategory(editing.id, { name: name.trim(), color })
        : createCategory(name, color, nextSort),
    t('admin.categories.saved'),
  );
  return (
    <form
      noValidate
      className="flex flex-col gap-3 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim().length < 2) {
          setError(t('admin.categories.noName'));
          return;
        }
        save.mutate(undefined, { onSuccess: onDone });
      }}
    >
      <TextField
        label={t('admin.categories.name')}
        maxLength={30}
        error={error}
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setError(undefined);
        }}
      />
      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold text-sub">
          {t('admin.categories.color')}
        </legend>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              style={{ backgroundColor: c }}
              className="size-9 rounded-full aria-pressed:ring-2 aria-pressed:ring-ink aria-pressed:ring-offset-2 aria-pressed:ring-offset-surface"
            />
          ))}
        </div>
      </fieldset>
      <span
        style={{ backgroundColor: color }}
        className="inline-flex h-9 self-start items-center rounded-chip px-3 text-sm font-semibold text-white"
      >
        {name.trim() || t('admin.categories.preview')} 5
      </span>
      <Button type="submit" variant="primary" size="lg" block disabled={save.isPending}>
        {save.isPending ? t('common.saving') : t('admin.categories.save')}
      </Button>
    </form>
  );
}

/** The categories: add, rename, colour, order, approve the suggested ones, delete. */
function Categories({ list }: { list: readonly CategoryRow[] }) {
  const { t } = useTranslation();
  const [form, setForm] = useState<{ editing: CategoryRow | null } | null>(null);
  const [deleting, setDeleting] = useState<CategoryRow | null>(null);
  const move = useAdminMutation(async (v: { index: number; delta: -1 | 1 }) => {
    for (const r of reorder(list, v.index, v.delta))
      await updateCategory(r.id, { sort_order: r.sort_order });
  });
  const approve = useAdminMutation(
    (id: string) => updateCategory(id, { status: 'active' }),
    t('admin.categories.approved'),
  );
  const remove = useAdminMutation(
    (id: string) => deleteCategory(id),
    t('admin.categories.deleted'),
  );
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold">{t('admin.categories.title')}</h3>
        <Button variant="primary" onClick={() => setForm({ editing: null })}>
          {t('admin.categories.new')}
        </Button>
      </div>
      <p className="text-xs text-sub">{t('admin.categories.hint')}</p>
      <ul className="divide-y divide-line">
        {list.map((c, i) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2 py-2.5">
            <span
              style={{ backgroundColor: c.color }}
              className="inline-flex h-8 items-center rounded-chip px-3 text-sm font-semibold text-white"
            >
              {c.name}
            </span>
            {c.status === 'pending' ? (
              <span className="rounded-chip bg-gold-soft px-1.5 text-xs font-semibold text-gold-ink">
                {t('admin.categories.suggested')}
              </span>
            ) : null}
            <span className="ms-auto flex flex-wrap gap-1.5">
              {c.status === 'pending' ? (
                <Button
                  variant="primary"
                  disabled={approve.isPending}
                  onClick={() => approve.mutate(c.id)}
                >
                  {t('admin.review.approve')}
                </Button>
              ) : null}
              <Button
                aria-label={`${t('admin.ads.up')}: ${c.name}`}
                disabled={i === 0 || move.isPending}
                onClick={() => move.mutate({ index: i, delta: -1 })}
              >
                ↑
              </Button>
              <Button
                aria-label={`${t('admin.ads.down')}: ${c.name}`}
                disabled={i === list.length - 1 || move.isPending}
                onClick={() => move.mutate({ index: i, delta: 1 })}
              >
                ↓
              </Button>
              <Button onClick={() => setForm({ editing: c })}>{t('admin.coupons.edit')}</Button>
              <Button variant="danger" onClick={() => setDeleting(c)}>
                {t('admin.coupons.delete')}
              </Button>
            </span>
          </li>
        ))}
      </ul>
      <Sheet
        open={form !== null}
        onOpenChange={(o) => !o && setForm(null)}
        title={form?.editing ? t('admin.categories.edit') : t('admin.categories.new')}
      >
        {form ? (
          <CategoryForm
            key={form.editing?.id ?? 'new'}
            editing={form.editing}
            nextSort={Math.max(0, ...list.map((c) => c.sort_order)) + 1}
            onDone={() => setForm(null)}
          />
        ) : null}
      </Sheet>
      <ConfirmSheet
        open={deleting !== null}
        danger
        title={t('admin.categories.deleteTitle', { name: deleting?.name ?? '' })}
        body={t('admin.categories.deleteBody')}
        confirmLabel={t('admin.coupons.delete')}
        busy={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) });
        }}
      />
    </section>
  );
}

type Tab = 'list' | 'requests' | 'categories';
const TABS: readonly Tab[] = ['list', 'requests', 'categories'];

/** «المعلنين»: three tabs: the advertisers, the requests to become one, and the ad categories. */
export function AdvertisersSection() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('list');
  const categories = useQuery({ queryKey: ['admin', 'categories'], queryFn: listCategoriesAdmin });
  const requests = useQuery({
    queryKey: ['admin', 'advertiser-requests'],
    queryFn: listAdvertiserRequests,
    refetchInterval: 60_000,
  });
  const pending = (requests.data ?? []).filter((r) => r.status === 'pending').length;
  return (
    <div className="flex flex-col gap-4 ps-4 pe-4 py-4">
      <div
        role="tablist"
        aria-label={t('admin.advertisers.tabsLabel')}
        className="flex gap-2 overflow-x-auto [scrollbar-width:none]"
      >
        {TABS.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => {
              setTab(k);
            }}
            className="relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-pill bg-chip px-4 text-sm font-semibold whitespace-nowrap aria-selected:bg-primary aria-selected:text-on-primary"
          >
            {t(`admin.advertisers.tabs.${k}`)}
            {k === 'requests' && pending ? (
              <span className="rounded-full bg-gold-soft px-1.5 text-xs text-gold-ink">
                {pending}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === 'list' ? <AdvertisersList /> : null}
        {tab === 'requests' ? <Requests categories={categories.data ?? []} /> : null}
        {tab === 'categories' ? <Categories list={categories.data ?? []} /> : null}
      </div>
    </div>
  );
}
