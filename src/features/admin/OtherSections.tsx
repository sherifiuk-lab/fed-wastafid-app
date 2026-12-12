import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  broadcast,
  clearNotifications,
  deleteNotification,
  getSettings,
  listAdvertisersAdmin,
  listNotifications,
  saveSettings,
  type NotificationRow,
  type SettingsValues,
} from '@/api/admin';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { toast } from '@/components/ui/toast';
import { formatDateTime } from '@/features/rewards/format';
import { formatCount } from '@/lib/format';
import { digitsOnly } from '@/lib/phone';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { HOME_BUTTONS } from '@/features/notifications/homeButtons';
import { useAdminMutation } from './useAdminMutation';

/** A message from the admin to every registered member (pushed in waves). */
function BroadcastForm() {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [advertiserId, setAdvertiserId] = useState('');
  const [onHome, setOnHome] = useState(false);
  const [button, setButton] = useState('');
  const [buttonLabel, setButtonLabel] = useState('');
  const [buttonUrl, setButtonUrl] = useState('');
  const [buttonError, setButtonError] = useState<string | undefined>();
  const advertisers = useQuery({
    queryKey: ['admin', 'advertiser-choices'],
    queryFn: listAdvertisersAdmin,
  });
  const send = useAdminMutation(() =>
    broadcast(
      title.trim(),
      body.trim(),
      advertiserId || null,
      onHome
        ? { button, label: button === 'app' ? '' : buttonLabel.trim(), url: buttonUrl.trim() }
        : null,
    ),
  );
  const [confirming, setConfirming] = useState(false);
  return (
    <form
      noValidate
      className="mb-4 flex flex-col gap-2 rounded-xl border border-line p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) {
          setError(t('admin.notifications.broadcastNoTitle'));
          return;
        }
        if (onHome && button === 'advertiser' && !advertiserId) {
          setButtonError(t('admin.notifications.buttonNeedsAdvertiser'));
          return;
        }
        if (onHome && button === 'link' && !/^https:\/\/\S+$/i.test(buttonUrl.trim())) {
          setButtonError(t('admin.notifications.buttonBadLink'));
          return;
        }
        setConfirming(true);
      }}
    >
      <h3 className="text-base font-bold">{t('admin.notifications.broadcast')}</h3>
      <p className="text-xs text-sub">{t('admin.notifications.broadcastHint')}</p>
      <TextField
        label={t('admin.notifications.broadcastTitle')}
        maxLength={80}
        value={title}
        error={error}
        onChange={(e) => {
          setTitle(e.target.value);
          setError(undefined);
        }}
      />
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-sub">
          {t('admin.notifications.broadcastBody')}
        </span>
        <textarea
          rows={3}
          maxLength={300}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className="w-full rounded-chip border border-line bg-surface p-3 text-[16px] outline-none focus:border-ink"
        />
      </label>
      {advertisers.data?.length ? (
        <SelectField
          label={t('admin.notifications.broadcastAdvertiser')}
          placeholder={t('admin.notifications.broadcastNoAdvertiser')}
          options={advertisers.data.map((a) => ({
            value: a.id,
            label: a.governorate ? `${a.name} — ${a.governorate}` : a.name,
          }))}
          value={advertiserId}
          onChange={(e) => setAdvertiserId(e.target.value)}
        />
      ) : null}
      <label className="flex min-h-tap cursor-pointer items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={onHome}
          onChange={(e) => setOnHome(e.target.checked)}
          className="mt-0.5 size-5 shrink-0 accent-ink"
        />
        <span>
          <span className="font-semibold">{t('admin.notifications.broadcastOnHome')}</span>
          <span className="block text-xs text-sub">
            {t('admin.notifications.broadcastOnHomeHint')}
          </span>
        </span>
      </label>
      {onHome ? (
        <div className="flex flex-col gap-2 rounded-chip bg-line/30 p-2">
          <SelectField
            label={t('admin.notifications.button')}
            placeholder={t('admin.notifications.buttonNone')}
            options={HOME_BUTTONS.map((b) => ({
              value: b.key,
              label: `${b.icon} ${t(`home.notice.buttons.${b.key}`)}`,
            }))}
            value={button}
            error={buttonError}
            onChange={(e) => {
              setButton(e.target.value);
              setButtonError(undefined);
            }}
          />
          {button === 'link' ? (
            <TextField
              label={t('admin.notifications.buttonUrl')}
              dir="ltr"
              inputMode="url"
              placeholder="https://"
              maxLength={500}
              value={buttonUrl}
              onChange={(e) => {
                setButtonUrl(e.target.value);
                setButtonError(undefined);
              }}
            />
          ) : null}
          {button === 'app' ? (
            <p className="text-xs text-sub">{t('admin.notifications.buttonAppHint')}</p>
          ) : button ? (
            <TextField
              label={t('admin.notifications.buttonLabel')}
              hint={t('admin.notifications.buttonLabelHint')}
              maxLength={30}
              value={buttonLabel}
              onChange={(e) => setButtonLabel(e.target.value)}
            />
          ) : null}
        </div>
      ) : null}
      <Button type="submit" variant="primary" className="self-start" disabled={send.isPending}>
        {t('admin.notifications.broadcastSend')}
      </Button>
      <ConfirmSheet
        open={confirming}
        title={t('admin.notifications.broadcastConfirmTitle')}
        body={t(
          onHome
            ? 'admin.notifications.broadcastConfirmBodyHome'
            : 'admin.notifications.broadcastConfirmBody',
          { title: title.trim() },
        )}
        confirmLabel={t('admin.notifications.broadcastSend')}
        busy={send.isPending}
        onClose={() => setConfirming(false)}
        onConfirm={() => {
          send.mutate(undefined, {
            onSuccess: (count) => {
              toast(t('admin.notifications.broadcastDone', { count: formatCount(Number(count)) }));
              setTitle('');
              setBody('');
              setAdvertiserId('');
              setOnHome(false);
              setButton('');
              setButtonLabel('');
              setButtonUrl('');
              setConfirming(false);
            },
          });
        }}
      />
    </form>
  );
}

export function NotificationsSection() {
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: ['admin', 'notifications'],
    queryFn: () => listNotifications(100),
  });
  const [confirm, setConfirm] = useState(false);
  const [removing, setRemoving] = useState<NotificationRow | null>(null);
  const clear = useAdminMutation(() => clearNotifications(), t('admin.notifications.cleared'));
  const remove = useAdminMutation(
    (id: string) => deleteNotification(id),
    t('admin.notifications.deleted'),
  );
  const rows = q.data ?? [];
  return (
    <div className="ps-4 pe-4 py-4">
      <BroadcastForm />
      {rows.length ? (
        <>
          <div className="mb-2 flex justify-end">
            <Button variant="danger" onClick={() => setConfirm(true)}>
              {t('admin.notifications.clear')}
            </Button>
          </div>
          <ul className="divide-y divide-line">
            {rows.map((n) => (
              <li key={n.id} className="flex items-start gap-2 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold">{n.title}</p>
                  {n.body ? <p className="text-sm">{n.body}</p> : null}
                  <p className="text-xs text-sub">{formatDateTime(n.created_at)}</p>
                </div>
                <Button
                  aria-label={`${t('admin.notifications.delete')}: ${n.title}`}
                  disabled={remove.isPending}
                  onClick={() => setRemoving(n)}
                >
                  {t('admin.notifications.delete')}
                </Button>
              </li>
            ))}
          </ul>
        </>
      ) : q.isFetched ? (
        <p className="py-8 text-center text-sm text-sub">{t('admin.notifications.empty')}</p>
      ) : null}
      <ConfirmSheet
        open={removing !== null}
        danger
        title={t('admin.notifications.deleteTitle', { title: removing?.title ?? '' })}
        confirmLabel={t('admin.notifications.delete')}
        busy={remove.isPending}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) remove.mutate(removing.id, { onSuccess: () => setRemoving(null) });
        }}
      />
      <ConfirmSheet
        open={confirm}
        danger
        title={t('admin.notifications.clearTitle')}
        confirmLabel={t('admin.notifications.clear')}
        busy={clear.isPending}
        onClose={() => setConfirm(false)}
        onConfirm={() => clear.mutate(undefined, { onSuccess: () => setConfirm(false) })}
      />
    </div>
  );
}

const NUMBER_FIELDS = [
  { key: 'points_per_contact', label: 'perContact', max: 100 },
  { key: 'points_per_open', label: 'perOpen', max: 100 },
  { key: 'welcome_points', label: 'welcomePoints', max: 100000 },
  { key: 'points_per_signup', label: 'perSignup', max: 1000 },
  { key: 'daily_points_cap', label: 'dailyCap', max: 100000 },
  { key: 'points_per_checkin', label: 'perCheckin', max: 100 },
  { key: 'streak_bonus', label: 'streakBonus', max: 1000 },
  { key: 'points_per_share', label: 'perShare', max: 1000 },
  { key: 'advertiser_min_reward_points', label: 'minRewardPoints', max: 100000 },
  { key: 'coupon_daily_limit', label: 'couponDailyLimit', max: 1000 },
] as const;

function SettingsForm({ initial }: { initial: SettingsValues }) {
  const { t } = useTranslation();
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof SettingsValues, string>>>({});
  const save = useAdminMutation((values: SettingsValues) => saveSettings(values), t('admin.saved'));

  const submit = () => {
    const next: typeof errors = {};
    const clean = { ...v };
    for (const f of NUMBER_FIELDS) {
      const n = Number(digitsOnly(v[f.key]));
      if (v[f.key].trim() === '' || Number.isNaN(n) || n > f.max)
        next[f.key] = t('admin.settings.errors.number', { max: f.max });
      clean[f.key] = String(n);
    }
    clean.admin_phone = digitsOnly(v.admin_phone);
    if (clean.admin_phone.length < 7) next.admin_phone = t('admin.settings.errors.phone');
    clean.public_url = v.public_url.trim();
    if (clean.public_url && !/^https:\/\//i.test(clean.public_url))
      next.public_url = t('admin.settings.errors.url');
    setErrors(next);
    if (!Object.keys(next).length) save.mutate(clean);
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4 ps-4 pe-4 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <h3 className="text-base font-bold">{t('admin.settings.points')}</h3>
      {NUMBER_FIELDS.map((f) => (
        <TextField
          key={f.key}
          label={t(`admin.settings.${f.label}`)}
          inputMode="numeric"
          dir="ltr"
          value={v[f.key]}
          error={errors[f.key]}
          onChange={(e) => setV({ ...v, [f.key]: e.target.value })}
        />
      ))}
      <h3 className="pt-2 text-base font-bold">{t('admin.settings.general')}</h3>
      <TextField
        label={t('admin.settings.adminPhone')}
        type="tel"
        dir="ltr"
        value={v.admin_phone}
        error={errors.admin_phone}
        onChange={(e) => setV({ ...v, admin_phone: e.target.value })}
      />
      <TextField
        label={t('admin.settings.publicUrl')}
        type="url"
        dir="ltr"
        hint={t('admin.settings.publicUrlHint')}
        value={v.public_url}
        error={errors.public_url}
        onChange={(e) => setV({ ...v, public_url: e.target.value })}
      />
      <TextField
        label={t('admin.settings.leaderboardPrize')}
        maxLength={120}
        hint={t('admin.settings.leaderboardPrizeHint')}
        value={v.leaderboard_prize}
        onChange={(e) => setV({ ...v, leaderboard_prize: e.target.value })}
      />
      <h3 className="pt-2 text-base font-bold">{t('admin.settings.memberContent')}</h3>
      <label className="flex min-h-tap cursor-pointer items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={v.member_content_needs_approval !== 'false'}
          onChange={(e) =>
            setV({ ...v, member_content_needs_approval: e.target.checked ? 'true' : 'false' })
          }
          className="mt-0.5 size-5 shrink-0 accent-ink"
        />
        <span>
          <span className="font-semibold">{t('admin.settings.needsApproval')}</span>
          <span className="block text-xs text-sub">{t('admin.settings.needsApprovalHint')}</span>
        </span>
      </label>
      <Button type="submit" variant="primary" size="lg" block disabled={save.isPending}>
        {save.isPending ? t('common.saving') : t('admin.settings.save')}
      </Button>
    </form>
  );
}

export function SettingsSection() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['admin', 'settings'], queryFn: getSettings });
  if (!q.data) return <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>;
  return <SettingsForm initial={q.data} />;
}
