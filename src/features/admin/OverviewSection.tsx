import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getOverview } from '@/api/admin';
import { formatCount } from '@/lib/format';
import { formatDateTime } from '@/features/rewards/format';

function Tile({ value, label, to }: { value: number; label: string; to?: string }) {
  const body = (
    <>
      <span className="block text-xl font-bold tabular-nums">{formatCount(value)}</span>
      <span className="block text-xs text-sub">{label}</span>
    </>
  );
  return to ? (
    <Link to={to} className="block px-3 py-3 hover:bg-chip">
      {body}
    </Link>
  ) : (
    <div className="px-3 py-3">{body}</div>
  );
}

export function OverviewSection() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['admin', 'overview'], queryFn: getOverview });
  if (!q.data) return <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>;
  const d = q.data;
  return (
    <div className="divide-y divide-line">
      <div className="grid grid-cols-2 divide-x divide-y divide-line border-b border-line sm:grid-cols-3">
        <Tile value={d.members} label={t('admin.overview.members')} to="/admin/numbers" />
        <Tile value={d.newMembers} label={t('admin.overview.newMembers')} to="/admin/numbers" />
        <Tile value={d.registered} label={t('admin.overview.registered')} to="/admin/registered" />
        <Tile value={d.banned} label={t('admin.overview.banned')} to="/admin/registered" />
        <Tile value={d.ads} label={t('admin.overview.ads')} to="/admin/ads" />
        <Tile value={d.rewards} label={t('admin.overview.rewards')} to="/admin/rewards" />
        <Tile value={d.stats.opens_today} label={t('admin.overview.opensToday')} />
        <Tile value={d.stats.opens_total} label={t('admin.overview.opensTotal')} />
        <Tile value={d.stats.signups_total} label={t('admin.overview.signups')} />
        <Tile value={d.stats.contacts_total} label={t('admin.overview.contacts')} />
        <Tile value={d.stats.points_given} label={t('admin.overview.pointsGiven')} />
      </div>
      <section className="ps-4 pe-4 py-4">
        <h3 className="mb-2 text-base font-bold">{t('admin.overview.topSharers')}</h3>
        {d.stats.top_sharers.length ? (
          <ol className="divide-y divide-line">
            {d.stats.top_sharers.map((s, i) => (
              <li key={s.phone} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0 truncate">
                  {i + 1}. {s.name ?? '—'}{' '}
                  <bdi dir="ltr" className="text-sub">
                    {s.phone}
                  </bdi>
                </span>
                <span className="shrink-0 text-sub tabular-nums">
                  {t('admin.overview.opens', { count: s.opens })} •{' '}
                  {t('admin.overview.points', { count: s.points })}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-sub">{t('admin.overview.topEmpty')}</p>
        )}
      </section>
      <section className="ps-4 pe-4 py-4">
        <h3 className="mb-2 text-base font-bold">{t('admin.overview.latest')}</h3>
        {d.notifications.length ? (
          <ul className="divide-y divide-line">
            {d.notifications.map((n) => (
              <li key={n.id} className="py-2">
                <p className="text-sm font-semibold">{n.title}</p>
                <p className="text-xs text-sub">{n.body}</p>
                <p className="text-xs text-sub">{formatDateTime(n.created_at)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-sub">{t('admin.overview.latestEmpty')}</p>
        )}
      </section>
    </div>
  );
}
