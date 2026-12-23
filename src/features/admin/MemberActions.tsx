import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  adjustPoints,
  memberAction,
  resetMemberBirthday,
  setMemberRoles,
  type MemberAction,
  type MemberRolesRow,
  type RegisteredMember,
} from '@/api/admin';
import { setAdminHelper } from '@/api/delegates';
import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/toast';
import { formatDateTime } from '@/features/rewards/format';
import { digitsOnly } from '@/lib/phone';
import { formatCount } from '@/lib/format';
import { openExternal, whatsAppChatUrl } from '@/lib/whatsapp';
import { useAdminMutation } from './useAdminMutation';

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

/** The little badges next to a member's name: roles, delivery helper, ban. */
export function MemberBadges({
  member,
  roles,
  helper,
}: {
  member: RegisteredMember;
  roles: MemberRolesRow | undefined;
  helper: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      {roles?.can_advertise ? (
        <span className="ms-1.5 rounded-chip bg-chip px-1.5 text-xs font-semibold text-ok">
          {t('admin.roles.advertiserBadge')}
        </span>
      ) : null}
      {roles?.can_advertise && roles.can_create_coupons ? (
        <span className="ms-1.5 rounded-chip bg-chip px-1.5 text-xs font-semibold">
          {t('admin.roles.couponsBadge')}
        </span>
      ) : null}
      {roles?.can_create_rewards ? (
        <span className="ms-1.5 rounded-chip bg-gold-soft px-1.5 text-xs font-semibold text-gold-ink">
          {t('admin.roles.rewardsBadge')}
        </span>
      ) : null}
      {helper ? (
        <span className="ms-1.5 rounded-chip bg-chip px-1.5 text-xs font-semibold">
          {t('admin.roles.deliveryBadge')}
        </span>
      ) : null}
      {member.banned_until ? (
        <span className="ms-1.5 rounded-chip bg-live-soft px-1.5 text-xs font-semibold text-danger">
          {t('admin.registered.bannedUntil', { date: formatDateTime(member.banned_until) })}
        </span>
      ) : null}
    </>
  );
}

/**
 * The «⋮» menu of a member (the same one in «المسجلين» and «المعلنين»): WhatsApp, roles, points,
 * ban, log out, reset the code, delete. `extra` adds buttons under WhatsApp.
 */
export function MemberActions({
  member,
  roles,
  helpers,
  onClose,
  extra,
}: {
  member: RegisteredMember | null;
  roles: Record<string, MemberRolesRow | undefined>;
  helpers: ReadonlySet<string>;
  onClose: () => void;
  extra?: ((member: RegisteredMember) => ReactNode) | undefined;
}) {
  const { t } = useTranslation();
  const [pending, setPending] = useState<Pending>(null);
  const [pointsFor, setPointsFor] = useState<RegisteredMember | null>(null);
  const [birthdayFor, setBirthdayFor] = useState<RegisteredMember | null>(null);
  const resetBirthday = useAdminMutation(
    (phone: string) => resetMemberBirthday(phone),
    () => t('admin.registered.birthdayCleared'),
  );
  const [days, setDays] = useState('3');
  const [reason, setReason] = useState('');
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
  const run = (m: RegisteredMember, action: MemberAction) => {
    onClose();
    if (action === 'ban' || action === 'delete' || action === 'reset_pin' || action === 'logout') {
      setPending({ member: m, action });
      return;
    }
    act.mutate({ phone: m.phone, action });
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
    <>
      <Sheet
        open={member !== null}
        onOpenChange={(o) => !o && onClose()}
        title={member?.name ?? ''}
      >
        {member ? (
          <div className="flex flex-col gap-2 pb-2">
            <Button
              block
              variant="wa"
              onClick={() => openExternal(whatsAppChatUrl(member.phone, ''))}
            >
              {t('admin.registered.actions.whatsapp')}
            </Button>
            {extra?.(member)}
            <Button
              block
              onClick={() => {
                onClose();
                // An advertiser creates coupons and prizes too (like an approved request).
                const on = !roles[member.phone]?.can_advertise;
                grant.mutate({
                  phone: member.phone,
                  advertise: on,
                  ...(on ? { coupons: true, rewards: true } : {}),
                });
              }}
            >
              {roles[member.phone]?.can_advertise
                ? t('admin.roles.revokeAdvertiser')
                : t('admin.roles.grantAdvertiser')}
            </Button>
            <Button
              block
              onClick={() => {
                onClose();
                grant.mutate({
                  phone: member.phone,
                  rewards: !roles[member.phone]?.can_create_rewards,
                });
              }}
            >
              {roles[member.phone]?.can_create_rewards
                ? t('admin.roles.revokeRewards')
                : t('admin.roles.grantRewards')}
            </Button>
            {roles[member.phone]?.can_advertise ? (
              <Button
                block
                onClick={() => {
                  onClose();
                  grant.mutate({
                    phone: member.phone,
                    coupons: !roles[member.phone]?.can_create_coupons,
                  });
                }}
              >
                {roles[member.phone]?.can_create_coupons
                  ? t('admin.roles.revokeCoupons')
                  : t('admin.roles.grantCoupons')}
              </Button>
            ) : null}
            <Button
              block
              onClick={() => {
                onClose();
                setHelper.mutate({ phone: member.phone, on: !helpers.has(member.phone) });
              }}
            >
              {helpers.has(member.phone)
                ? t('admin.roles.revokeDelivery')
                : t('admin.roles.grantDelivery')}
            </Button>
            <Button
              block
              onClick={() => {
                onClose();
                setPointsFor(member);
              }}
            >
              {t('admin.registered.actions.points')}
            </Button>
            <Button
              block
              onClick={() => {
                onClose();
                setBirthdayFor(member);
              }}
            >
              {t('admin.registered.actions.clearBirthday')}
            </Button>
            {member.banned_until ? (
              <Button block onClick={() => run(member, 'unban')}>
                {t('admin.registered.actions.unban')}
              </Button>
            ) : (
              <Button block onClick={() => run(member, 'ban')}>
                {t('admin.registered.actions.ban')}
              </Button>
            )}
            <Button block onClick={() => run(member, 'logout')}>
              {t('admin.registered.actions.logout')}
            </Button>
            <Button block onClick={() => run(member, 'reset_pin')}>
              {t('admin.registered.actions.reset_pin')}
            </Button>
            <Button block variant="danger" onClick={() => run(member, 'delete')}>
              {t('admin.registered.actions.delete')}
            </Button>
          </div>
        ) : null}
      </Sheet>

      <PointsSheet member={pointsFor} onClose={() => setPointsFor(null)} />
      <ConfirmSheet
        open={birthdayFor !== null}
        title={t('admin.registered.clearBirthdayTitle', { name: birthdayFor?.name ?? '' })}
        body={t('admin.registered.clearBirthdayBody')}
        confirmLabel={t('admin.registered.actions.clearBirthday')}
        busy={resetBirthday.isPending}
        onConfirm={() => {
          if (birthdayFor)
            resetBirthday.mutate(birthdayFor.phone, { onSuccess: () => setBirthdayFor(null) });
        }}
        onClose={() => setBirthdayFor(null)}
      />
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
    </>
  );
}
