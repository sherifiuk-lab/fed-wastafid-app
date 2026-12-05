import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { getMemberRoles, getRegistered, type RegisteredMember } from '@/api/admin';
import { getAdminHelpers } from '@/api/delegates';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { formatDateTime } from '@/features/rewards/format';
import { GOVERNORATES } from '@/lib/governorates';
import { formatCount } from '@/lib/format';
import { MemberActions, MemberBadges } from './MemberActions';

const PAGE = 50;

/** Registered members (have a PIN), searched and paged on the server, with a ⋮ menu each. */
export function RegisteredSection() {
  const { t } = useTranslation();
  // «?q=» opens the list already searched (links from «كشف التلاعب»).
  const [params] = useSearchParams();
  const [search, setSearch] = useState(() => params.get('q') ?? '');
  const [governorate, setGovernorate] = useState('');
  const [menu, setMenu] = useState<RegisteredMember | null>(null);

  const q = useInfiniteQuery({
    queryKey: ['admin', 'registered', search.trim(), governorate],
    queryFn: ({ pageParam }) =>
      getRegistered({ search: search.trim(), governorate, offset: pageParam, limit: PAGE }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.rows.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
  });
  const rows = q.data?.pages.flatMap((p) => p.rows) ?? [];
  const first = q.data?.pages[0];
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
    <div className="ps-4 pe-4 py-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label={t('admin.registered.search')}
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
          }}
        />
        <SelectField
          label={t('auth.governorate')}
          placeholder={t('admin.registered.allGovernorates')}
          options={GOVERNORATES}
          value={governorate}
          onChange={(e) => {
            setGovernorate(e.target.value);
          }}
        />
      </div>
      {first ? (
        <p className="mt-3 text-sm text-sub">
          {t('admin.registered.total', { count: first.total, banned: formatCount(first.banned) })}
        </p>
      ) : null}
      {rows.length ? (
        <ul className="mt-2 divide-y divide-line">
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
                <p className="truncate text-xs text-sub">
                  {m.registered_at
                    ? t('admin.registered.joined', { date: formatDateTime(m.registered_at) })
                    : ''}
                  {m.invited_by
                    ? ` • ${t('admin.registered.invitedBy', { name: m.invited_by })}`
                    : ''}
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
        <p className="py-8 text-center text-sm text-sub">{t('admin.registered.empty')}</p>
      ) : null}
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

      <MemberActions
        member={menu}
        roles={roles}
        helpers={helpers}
        onClose={() => {
          setMenu(null);
        }}
      />
    </div>
  );
}
