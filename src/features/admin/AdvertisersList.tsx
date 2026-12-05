import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getAdvertisers, getMemberRoles, type AdvertiserMember } from '@/api/admin';
import { getAdminHelpers } from '@/api/delegates';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { formatCompact, formatCount } from '@/lib/format';
import { MemberActions, MemberBadges } from './MemberActions';

const PAGE = 50;

/**
 * «المعلنين»: every member who may advertise, with their numbers, and the same «⋮» menu as
 * «المسجلين» (roles, points, ban, log out, reset the code, delete) plus their public page.
 */
export function AdvertisersList() {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [menu, setMenu] = useState<AdvertiserMember | null>(null);
  const q = useInfiniteQuery({
    queryKey: ['admin', 'advertisers', search.trim()],
    queryFn: ({ pageParam }) =>
      getAdvertisers({ search: search.trim(), offset: pageParam, limit: PAGE }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.rows.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
  });
  const rows = q.data?.pages.flatMap((p) => p.rows) ?? [];
  const total = q.data?.pages[0]?.total;
  const phones = rows.map((m) => m.phone);
  const rolesQ = useQuery({
    queryKey: ['admin', 'roles', phones],
    queryFn: () => getMemberRoles(phones),
    enabled: phones.length > 0,
  });
  const roles = Object.fromEntries((rolesQ.data ?? []).map((r) => [r.phone, r]));
  const helpersQ = useQuery({
    queryKey: ['admin', 'helpers', phones],
    queryFn: () => getAdminHelpers(phones),
    enabled: phones.length > 0,
  });
  const helpers = helpersQ.data ?? new Set<string>();

  return (
    <section className="flex flex-col gap-3">
      <TextField
        label={t('admin.registered.search')}
        type="search"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
        }}
      />
      {total !== undefined ? (
        <p className="text-sm text-sub">{t('admin.advertisers.total', { count: total })}</p>
      ) : null}
      {rows.length ? (
        <ul className="divide-y divide-line">
          {rows.map((m) => (
            <li key={m.phone} className="flex items-center gap-3 py-3">
              <Avatar name={m.name} seed={m.phone} src={m.avatar} size={40} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">
                  {m.name}
                  <MemberBadges member={m} roles={roles[m.phone]} helper={helpers.has(m.phone)} />
                </p>
                <p className="text-xs text-sub">
                  <bdi dir="ltr" className="tabular-nums">
                    {m.phone}
                  </bdi>
                  {m.governorate ? ` • ${m.governorate}` : ''} •{' '}
                  {t('rewards.points', { count: m.points })}
                </p>
                <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-sub tabular-nums">
                  <span>
                    {t('admin.advertisers.stats.ads', {
                      live: formatCount(m.ads_published),
                      total: formatCount(m.ads_total),
                    })}
                  </span>
                  {m.ads_pending ? (
                    <span className="font-semibold text-gold-ink">
                      {t('admin.advertisers.stats.pending', { count: formatCount(m.ads_pending) })}
                    </span>
                  ) : null}
                  <span>
                    {t('admin.advertisers.stats.views', { count: formatCompact(m.views) })}
                  </span>
                  <span>
                    {t('admin.advertisers.stats.followers', { count: formatCompact(m.followers) })}
                  </span>
                  <span>{t('admin.advertisers.stats.coupons', { count: m.coupons })}</span>
                  <span>{t('admin.advertisers.stats.rewards', { count: m.rewards })}</span>
                </p>
              </div>
              <button
                type="button"
                aria-label={t('admin.registered.menu', { name: m.name })}
                onClick={() => {
                  setMenu(m);
                }}
                className="relative grid size-9 shrink-0 place-items-center rounded-full text-xl hover:bg-chip after:absolute after:-inset-1 after:content-['']"
              >
                <span aria-hidden>⋮</span>
              </button>
            </li>
          ))}
        </ul>
      ) : q.isFetched ? (
        <p className="py-8 text-center text-sm text-sub">{t('admin.advertisers.listEmpty')}</p>
      ) : null}
      {q.hasNextPage ? (
        <Button block disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
          {t('admin.registered.more')}
        </Button>
      ) : null}
      <MemberActions
        member={menu}
        roles={roles}
        helpers={helpers}
        onClose={() => {
          setMenu(null);
        }}
        extra={(m) => {
          const adv = rows.find((r) => r.phone === m.phone);
          return adv ? (
            <Link
              to={`/advertiser/${adv.id}`}
              className="relative inline-flex h-11 w-full items-center justify-center rounded-pill bg-chip px-5 text-base font-semibold hover:bg-chip-hover"
            >
              {t('admin.advertisers.publicPage')}
            </Link>
          ) : null;
        }}
      />
    </section>
  );
}
