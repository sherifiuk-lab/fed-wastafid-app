import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DEVICE_KINDS, getAppUsage, type DeviceKind } from '@/api/devices';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { cn } from '@/components/ui/cn';
import { useErrorText } from '@/features/account/useErrorText';
import { relativeTime } from '@/features/notifications/relativeTime';
import { formatCount } from '@/lib/format';

const PAGE = 50;
const ICON: Record<DeviceKind, string> = { app: '📱', pwa: '⭐', web: '🌐' };
const TONE: Record<DeviceKind, string> = {
  app: 'bg-brand text-white',
  pwa: 'bg-gold-soft text-gold-ink',
  web: 'bg-chip text-ink',
};

/** «التطبيق والموقع»: who uses the app, the installed site and the browser (30 days). */
export function DevicesSection() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const [kind, setKind] = useState<DeviceKind | ''>('');
  const [search, setSearch] = useState('');
  const q = useInfiniteQuery({
    queryKey: ['admin', 'app-usage', kind, search.trim()],
    queryFn: ({ pageParam }) =>
      getAppUsage({ kind, search: search.trim(), offset: pageParam, limit: PAGE }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.rows.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
    placeholderData: keepPreviousData,
  });
  const first = q.data?.pages[0];
  const rows = q.data?.pages.flatMap((p) => p.rows) ?? [];

  if (q.isPending)
    return <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>;
  if (!first) return <p className="py-8 text-center text-sm text-sub">{errorText(q.error)}</p>;

  return (
    <div className="ps-4 pe-4 py-4">
      <div role="group" aria-label={t('admin.devices.filter')} className="grid grid-cols-3 gap-2">
        {DEVICE_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => {
              setKind(kind === k ? '' : k);
            }}
            className={cn(
              'flex flex-col items-center rounded-chip border-2 bg-chip px-1 py-3 text-center',
              kind === k ? 'border-brand' : 'border-transparent',
            )}
          >
            <span aria-hidden className="text-xl">
              {ICON[k]}
            </span>
            <span className="text-xl font-extrabold tabular-nums">
              {formatCount(first.kinds[k].members)}
            </span>
            <span className="text-xs font-bold">{t(`admin.devices.kinds.${k}`)}</span>
            <span className="text-[11px] text-sub">
              {t('admin.devices.visitors', { n: formatCount(first.kinds[k].visitors) })}
            </span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-sub">
        {t('admin.devices.hint', { n: formatCount(first.members) })}
      </p>
      <div className="mt-3">
        <TextField
          label={t('admin.registered.search')}
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
          }}
        />
      </div>
      {rows.length ? (
        <ul className="mt-2 divide-y divide-line">
          {rows.map((m) => (
            <li key={m.id} className="py-3">
              <p className="truncate text-sm font-bold">
                {m.name}{' '}
                <bdi dir="ltr" className="text-xs font-normal text-sub">
                  {m.phone}
                </bdi>
              </p>
              <p className="mt-1 flex flex-wrap gap-1.5">
                {m.uses.map((u) => (
                  <span
                    key={u.kind}
                    className={cn(
                      'rounded-pill px-2 py-0.5 text-[11px] font-bold whitespace-nowrap',
                      TONE[u.kind],
                    )}
                  >
                    {ICON[u.kind]} {t(`admin.devices.kinds.${u.kind}`)}
                    {u.app ? ` ${u.app.split('-')[0] ?? ''}` : ''} · {relativeTime(u.last_at)}
                  </span>
                ))}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-8 text-center text-sm text-sub">{t('admin.registered.empty')}</p>
      )}
      {q.hasNextPage ? (
        <Button
          block
          className="mt-2"
          disabled={q.isFetchingNextPage}
          onClick={() => void q.fetchNextPage()}
        >
          {t('admin.registered.more')}
        </Button>
      ) : null}
    </div>
  );
}
