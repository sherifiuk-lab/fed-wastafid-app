import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import {
  getMemberRoles,
  getRegistered,
  adjustPoints,
  memberAction,
  setMemberRoles,
  type MemberAction,
  type RegisteredMember,
} from '@/api/admin';
import { getAdminHelpers, setAdminHelper } from '@/api/delegates';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/toast';
import { formatDateTime } from '@/features/rewards/format';
import { GOVERNORATES } from '@/lib/governorates';
import { digitsOnly } from '@/lib/phone';
import { formatCount } from '@/lib/format';
import { openExternal, whatsAppChatUrl } from '@/lib/whatsapp';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { useAdminMutation } from './useAdminMutation';

const PAGE = 50;

type Pending = {
  member: RegisteredMember;
  action: 'ban' | 'delete' | 'reset_pin' | 'logout';
} | null;

/** Add or take points by hand (compensation, a prize, fixing a mistake); the member sees why. */
function PointsSheet({
  member,
  onClose,
}: {
  member: RegisteredMember | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | undefined>();
  const save = useAdminMutation((delta: number) =>
    member ? adjustPoints(member.phone, delta, reason.trim()) : Promise.resolve(0),
  );
  const close = () => {
    setAmount('');
    setReason('');
    setError(undefined);
    onClose();
  };
  const apply = (sign: 1 | -1) => {
    const n = Number.parseInt(digitsOnly(amount), 10) || 0;
    if (n < 1) {
      setError(t('admin.coupons.badNumbers'));
      return;
    }
    save.mutate(sign * n, {
      onSuccess: (points) => {
        toast(t('admin.registered.pointsDone', { points: formatCount(Number(points)) }));
        close();
      },
    });
  };
  return (
    <Sheet
      open={member !== null}
      onOpenChange={(o) => !o && close()}
      title={t('admin.registered.pointsTitle', { name: member?.name ?? '' })}
      description={t('admin.registered.pointsNow', { points: formatCount(member?.points ?? 0) })}
    >
      <div className="flex flex-col gap-3 pb-2">
        <TextField
          label={t('admin.registered.pointsAmount')}
          inputMode="numeric"
          dir="ltr"
          value={amount}
          error={error}
          onChange={(e) => {
            setAmount(digitsOnly(e.target.value));
            setError(undefined);
          }}
        />
        <TextField
          label={t('admin.registered.pointsReason')}
          maxLength={200}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <div className="flex gap-2">
          <Button
            variant="primary"
            size="lg"
            className="flex-1"
            disabled={save.isPending}
            onClick={() => apply(1)}
          >
            {t('admin.registered.pointsAdd')}
          </Button>
          <Button
            variant="danger"
            size="lg"
            className="flex-1"
            disabled={save.isPending}
            onClick={() => apply(-1)}
          >
            {t('admin.registered.pointsTake')}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

/** Registered members (have a PIN), searched and paged on the server, with a ⋮ menu each. */
export function RegisteredSection() {
  const { t } = useTranslation();
  // «?q=» opens the list already searched (links from «كشف التلاعب»).
  const [params] = useSearchParams();
  const [search, setSearch] = useState(() => params.get('q') ?? '');
  const [governorate, setGovernorate] = useState('');
  const [menu, setMenu] = useState<RegisteredMember | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [pointsFor, setPointsFor] = useState<RegisteredMember | null>(null);
  const [days, setDays] = useState('3');
  const [reason, setReason] = useState('');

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
  const setHelper = useAdminMutation(
    (v: { phone: string; on: boolean }) => setAdminHelper(v.phone, v.on),
    (v) => t(v.on ? 'admin.roles.deliveryOn' : 'admin.roles.deliveryOff'),
  );
  const grant = useAdminMutation(
    (v: { phone: string; advertise?: boolean; rewards?: boolean; coupons?: boolean }) =>
      setMemberRoles(v.phone, v),
    (v) =>
      v.advertise !== undefined
        ? t(v.advertise ? 'admin.roles.advertiserOn' : 'admin.roles.advertiserOff')
        : v.coupons !== undefined
          ? t(v.coupons ? 'admin.roles.couponsOn' : 'admin.roles.couponsOff')
          : t(v.rewards ? 'admin.roles.rewardsOn' : 'admin.roles.rewardsOff'),
  );

  const act = useAdminMutation(
    (v: { phone: string; action: MemberAction; days?: number; reason?: string }) =>
      memberAction(v.phone, v.action, v.days, v.reason),
    (v) => t(`admin.registered.done.${v.action}`),
  );
  const run = (member: RegisteredMember, action: MemberAction) => {
    setMenu(null);
    if (action === 'ban' || action === 'delete' || action === 'reset_pin' || action === 'logout') {
      setPending({ member, action });
      return;
    }
    act.mutate({ phone: member.phone, action });
  };
  const confirm = () => {
    if (!pending) return;
    act.mutate(
      {
        phone: pending.member.phone,
        action: pending.action,
        days: Number(days) || 0,
        reason: reason.trim(),
      },
      {
        onSuccess: () => {
          setPending(null);
          setReason('');
        },
      },
    );
  };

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
                  {roles[m.phone]?.can_advertise ? (
                    <span className="ms-1.5 rounded-chip bg-chip px-1.5 text-xs font-semibold text-ok">
                      {t('admin.roles.advertiserBadge')}
                    </span>
                  ) : null}
                  {roles[m.phone]?.can_advertise && roles[m.phone]?.can_create_coupons ? (
                    <span className="ms-1.5 rounded-chip bg-chip px-1.5 text-xs font-semibold">
                      {t('admin.roles.couponsBadge')}
                    </span>
                  ) : null}
                  {roles[m.phone]?.can_create_rewards ? (
                    <span className="ms-1.5 rounded-chip bg-gold-soft px-1.5 text-xs font-semibold text-gold-ink">
                      {t('admin.roles.rewardsBadge')}
                    </span>
                  ) : null}
                  {helpers.has(m.phone) ? (
                    <span className="ms-1.5 rounded-chip bg-chip px-1.5 text-xs font-semibold">
                      {t('admin.roles.deliveryBadge')}
                    </span>
                  ) : null}
                  {m.banned_until ? (
                    <span className="ms-1.5 rounded-chip bg-live-soft px-1.5 text-xs font-semibold text-danger">
                      {t('admin.registered.bannedUntil', { date: formatDateTime(m.banned_until) })}
                    </span>
                  ) : null}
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

      <Sheet
        open={menu !== null}
        onOpenChange={(o) => !o && setMenu(null)}
        title={menu?.name ?? ''}
      >
        {menu ? (
          <div className="flex flex-col gap-2 pb-2">
            <Button
              block
              variant="wa"
              onClick={() => openExternal(whatsAppChatUrl(menu.phone, ''))}
            >
              {t('admin.registered.actions.whatsapp')}
            </Button>
            <Button
              block
              onClick={() => {
                setMenu(null);
                grant.mutate({ phone: menu.phone, advertise: !roles[menu.phone]?.can_advertise });
              }}
            >
              {roles[menu.phone]?.can_advertise
                ? t('admin.roles.revokeAdvertiser')
                : t('admin.roles.grantAdvertiser')}
            </Button>
            <Button
              block
              onClick={() => {
                setMenu(null);
                grant.mutate({
                  phone: menu.phone,
                  rewards: !roles[menu.phone]?.can_create_rewards,
                });
              }}
            >
              {roles[menu.phone]?.can_create_rewards
                ? t('admin.roles.revokeRewards')
                : t('admin.roles.grantRewards')}
            </Button>
            {roles[menu.phone]?.can_advertise ? (
              <Button
                block
                onClick={() => {
                  setMenu(null);
                  grant.mutate({
                    phone: menu.phone,
                    coupons: !roles[menu.phone]?.can_create_coupons,
                  });
                }}
              >
                {roles[menu.phone]?.can_create_coupons
                  ? t('admin.roles.revokeCoupons')
                  : t('admin.roles.grantCoupons')}
              </Button>
            ) : null}
            <Button
              block
              onClick={() => {
                setMenu(null);
                setHelper.mutate({ phone: menu.phone, on: !helpers.has(menu.phone) });
              }}
            >
              {helpers.has(menu.phone)
                ? t('admin.roles.revokeDelivery')
                : t('admin.roles.grantDelivery')}
            </Button>
            <Button
              block
              onClick={() => {
                setMenu(null);
                setPointsFor(menu);
              }}
            >
              {t('admin.registered.actions.points')}
            </Button>
            {menu.banned_until ? (
              <Button block onClick={() => run(menu, 'unban')}>
                {t('admin.registered.actions.unban')}
              </Button>
            ) : (
              <Button block onClick={() => run(menu, 'ban')}>
                {t('admin.registered.actions.ban')}
              </Button>
            )}
            <Button block onClick={() => run(menu, 'logout')}>
              {t('admin.registered.actions.logout')}
            </Button>
            <Button block onClick={() => run(menu, 'reset_pin')}>
              {t('admin.registered.actions.reset_pin')}
            </Button>
            <Button block variant="danger" onClick={() => run(menu, 'delete')}>
              {t('admin.registered.actions.delete')}
            </Button>
          </div>
        ) : null}
      </Sheet>

      <PointsSheet member={pointsFor} onClose={() => setPointsFor(null)} />
      <ConfirmSheet
        open={pending?.action === 'ban'}
        title={t('admin.registered.banTitle', { name: pending?.member.name ?? '' })}
        confirmLabel={t('admin.registered.banSubmit')}
        busy={act.isPending}
        onConfirm={confirm}
        onClose={() => {
          setPending(null);
        }}
      >
        <TextField
          label={t('admin.registered.banDays')}
          type="number"
          inputMode="numeric"
          min={1}
          max={3650}
          value={days}
          onChange={(e) => {
            setDays(e.target.value);
          }}
        />
        <TextField
          label={t('admin.registered.banReason')}
          maxLength={120}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
          }}
        />
      </ConfirmSheet>
      <ConfirmSheet
        open={pending?.action === 'logout'}
        title={t('admin.registered.logoutTitle', { name: pending?.member.name ?? '' })}
        body={t('admin.registered.logoutBody')}
        confirmLabel={t('admin.registered.actions.logout')}
        busy={act.isPending}
        onConfirm={confirm}
        onClose={() => {
          setPending(null);
        }}
      />
      <ConfirmSheet
        open={pending?.action === 'reset_pin'}
        title={t('admin.registered.resetTitle', { name: pending?.member.name ?? '' })}
        body={t('admin.registered.resetBody')}
        confirmLabel={t('admin.registered.actions.reset_pin')}
        busy={act.isPending}
        onConfirm={confirm}
        onClose={() => {
          setPending(null);
        }}
      />
      <ConfirmSheet
        open={pending?.action === 'delete'}
        danger
        title={t('admin.registered.deleteTitle', { name: pending?.member.name ?? '' })}
        body={t('admin.registered.deleteBody')}
        confirmLabel={t('admin.registered.deleteSubmit')}
        busy={act.isPending}
        onConfirm={confirm}
        onClose={() => {
          setPending(null);
        }}
      />
    </div>
  );
}
