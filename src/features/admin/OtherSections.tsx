import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  clearNotifications,
  getSettings,
  listClaims,
  listNotifications,
  saveSettings,
  type SettingsValues,
} from '@/api/admin';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { formatDateTime } from '@/features/rewards/format';
import { digitsOnly } from '@/lib/phone';
import { ConfirmSheet } from './ConfirmSheet';
import { useAdminMutation } from './useAdminMutation';

export function NotificationsSection() {
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: ['admin', 'notifications'],
    queryFn: () => listNotifications(100),
  });
  const [confirm, setConfirm] = useState(false);
  const clear = useAdminMutation(() => clearNotifications(), t('admin.notifications.cleared'));
  const rows = q.data ?? [];
  return (
    <div className="ps-4 pe-4 py-4">
      {rows.length ? (
        <>
          <div className="mb-2 flex justify-end">
            <Button variant="danger" onClick={() => setConfirm(true)}>
              {t('admin.notifications.clear')}
            </Button>
          </div>
          <ul className="divide-y divide-line">
            {rows.map((n) => (
              <li key={n.id} className="py-2.5">
                <p className="text-sm font-bold">{n.title}</p>
                {n.body ? <p className="text-sm">{n.body}</p> : null}
                <p className="text-xs text-sub">{formatDateTime(n.created_at)}</p>
              </li>
            ))}
          </ul>
        </>
      ) : q.isFetched ? (
        <p className="py-8 text-center text-sm text-sub">{t('admin.notifications.empty')}</p>
      ) : null}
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
  { key: 'points_per_signup', label: 'perSignup', max: 1000 },
  { key: 'daily_points_cap', label: 'dailyCap', max: 100000 },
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

/** Legacy redemption requests, kept read-only (HANDOFF §7.8). */
export function ClaimsSection() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['admin', 'claims'], queryFn: listClaims });
  const rows = q.data ?? [];
  return (
    <div className="ps-4 pe-4 py-4">
      <p className="mb-2 rounded-chip bg-chip px-3 py-2 text-sm text-sub">
        {t('admin.claims.readOnly')}
      </p>
      {rows.length ? (
        <ul className="divide-y divide-line">
          {rows.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold">{c.reward_title}</p>
                <p className="text-xs text-sub">
                  {c.member_name} <bdi dir="ltr">{c.member_phone}</bdi> •{' '}
                  {t('admin.claims.points', { count: c.points })} • {formatDateTime(c.created_at)}
                </p>
              </div>
              <span className="shrink-0 rounded-chip bg-chip px-2 py-0.5 text-xs font-semibold">
                {c.status === 'delivered' ? t('admin.claims.delivered') : t('admin.claims.pending')}
              </span>
            </li>
          ))}
        </ul>
      ) : q.isFetched ? (
        <p className="py-8 text-center text-sm text-sub">{t('admin.claims.empty')}</p>
      ) : null}
    </div>
  );
}
