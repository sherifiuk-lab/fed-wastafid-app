import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  addMember,
  listAllMembers,
  listMembers,
  markAllSeen,
  memberAction,
  type MemberRow,
} from '@/api/admin';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { normalizeEgyptianPhone } from '@/lib/phone';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { toCsv } from './lib';
import { useAdminMutation } from './useAdminMutation';

const PAGE = 50;

function download(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 4000);
}

/** Every number the admin has (registered or sent by members), paged on the server (HANDOFF §7.6). */
export function NumbersSection() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const [search, setSearch] = useState('');
  const [onlyNew, setOnlyNew] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState<string | undefined>();
  const [deleting, setDeleting] = useState<MemberRow | null>(null);
  const [exporting, setExporting] = useState(false);

  const q = useInfiniteQuery({
    queryKey: ['admin', 'numbers', search.trim(), onlyNew],
    queryFn: ({ pageParam }) => listMembers({ search, onlyNew, offset: pageParam, limit: PAGE }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.rows.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
  });
  const rows = q.data?.pages.flatMap((p) => p.rows) ?? [];
  const total = q.data?.pages[0]?.total ?? 0;

  const seen = useAdminMutation(() => markAllSeen(), t('admin.numbers.markedSeen'));
  const [confirmSeen, setConfirmSeen] = useState(false);
  const add = useAdminMutation(
    (v: { name: string; phone: string }) => addMember(v.name, v.phone),
    t('admin.numbers.added'),
  );
  const remove = useAdminMutation(
    (p: string) => memberAction(p, 'delete'),
    t('admin.numbers.deleted'),
  );

  const exportCsv = async () => {
    setExporting(true);
    try {
      const all = await listAllMembers();
      const c = (k: 'name' | 'phone' | 'invitedBy' | 'status' | 'registered' | 'new' | 'seen') =>
        t(`admin.numbers.csv.${k}`);
      download(
        toCsv([
          [c('name'), c('phone'), c('invitedBy'), c('status')],
          ...all.map((m) => [
            m.name,
            m.phone,
            m.invited_by ?? '',
            m.registered_at ? c('registered') : m.is_new ? c('new') : c('seen'),
          ]),
        ]),
        `fed-wastafid-numbers-${new Date().toISOString().slice(0, 10)}.csv`,
      );
      toast(t('admin.numbers.exported'));
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="ps-4 pe-4 py-4">
      <TextField
        label={t('admin.numbers.search')}
        type="search"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
        }}
      />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="flex min-h-tap cursor-pointer items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={onlyNew}
            onChange={(e) => {
              setOnlyNew(e.target.checked);
            }}
            className="size-5 accent-ink"
          />
          {t('admin.numbers.onlyNew')}
        </label>
        <Button onClick={() => setAdding(true)}>{t('admin.numbers.add')}</Button>
        <Button disabled={seen.isPending} onClick={() => setConfirmSeen(true)}>
          {t('admin.numbers.markSeen')}
        </Button>
        <Button disabled={exporting} onClick={() => void exportCsv()}>
          {t('admin.numbers.export')}
        </Button>
      </div>
      <p className="mt-3 text-sm text-sub">
        {t('admin.numbers.total', { count: total, fresh: rows.filter((r) => r.is_new).length })}
      </p>
      {rows.length ? (
        <ul className="mt-2 divide-y divide-line">
          {rows.map((m) => (
            <li key={m.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">
                  {m.name}
                  {m.is_new ? (
                    <span className="ms-1.5 rounded-chip bg-gold-soft px-1.5 text-xs font-semibold text-gold-ink">
                      {t('admin.numbers.new')}
                    </span>
                  ) : null}
                  {m.registered_at ? (
                    <span className="ms-1.5 rounded-chip bg-chip px-1.5 text-xs font-semibold text-ok">
                      {t('admin.numbers.registered')}
                    </span>
                  ) : null}
                </p>
                <p className="truncate text-xs text-sub">
                  <bdi dir="ltr" className="tabular-nums">
                    {m.phone}
                  </bdi>
                  {m.invited_by ? ` • ${t('admin.numbers.invitedBy', { name: m.invited_by })}` : ''}
                </p>
              </div>
              <Button variant="danger" onClick={() => setDeleting(m)}>
                {t('admin.numbers.delete')}
              </Button>
            </li>
          ))}
        </ul>
      ) : q.isFetched ? (
        <p className="py-8 text-center text-sm text-sub">{t('admin.numbers.empty')}</p>
      ) : null}
      {q.hasNextPage ? (
        <Button
          block
          className="mt-2"
          disabled={q.isFetchingNextPage}
          onClick={() => void q.fetchNextPage()}
        >
          {t('admin.numbers.more')}
        </Button>
      ) : null}

      <ConfirmSheet
        open={confirmSeen}
        title={t('admin.numbers.markSeenTitle')}
        body={t('admin.numbers.markSeenBody')}
        confirmLabel={t('admin.numbers.markSeen')}
        busy={seen.isPending}
        onClose={() => setConfirmSeen(false)}
        onConfirm={() => seen.mutate(undefined, { onSuccess: () => setConfirmSeen(false) })}
      />
      <ConfirmSheet
        open={adding}
        title={t('admin.numbers.addTitle')}
        confirmLabel={t('admin.numbers.add')}
        busy={add.isPending}
        onClose={() => setAdding(false)}
        onConfirm={() => {
          const p = normalizeEgyptianPhone(phone);
          if (!p) {
            setPhoneError(t('auth.validation.phone'));
            return;
          }
          add.mutate(
            { name: name.trim() || 'عضو', phone: p },
            {
              onSuccess: () => {
                setAdding(false);
                setName('');
                setPhone('');
              },
            },
          );
        }}
      >
        <TextField label={t('auth.name')} value={name} onChange={(e) => setName(e.target.value)} />
        <TextField
          label={t('auth.phone')}
          type="tel"
          dir="ltr"
          value={phone}
          error={phoneError}
          onChange={(e) => {
            setPhone(e.target.value);
            setPhoneError(undefined);
          }}
        />
      </ConfirmSheet>
      <ConfirmSheet
        open={deleting !== null}
        danger
        title={t('admin.registered.deleteTitle', { name: deleting?.name ?? '' })}
        body={t('admin.registered.deleteBody')}
        confirmLabel={t('admin.registered.deleteSubmit')}
        busy={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.phone, { onSuccess: () => setDeleting(null) });
        }}
      />
    </div>
  );
}
