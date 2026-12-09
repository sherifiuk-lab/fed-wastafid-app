import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getNotificationPrefs,
  NOTIFICATION_CATEGORIES,
  setNotificationPrefs,
  type NotificationPrefs,
} from '@/api/notifications';
import { Sheet } from '@/components/ui/Sheet';
import { toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { useSession } from '@/state/session';
import { CATEGORY_LOOK, hhmm } from './categories';

const HOURS = Array.from({ length: 24 }, (_, h) => h * 60);

function Switch({
  on,
  label,
  onChange,
}: {
  on: boolean;
  label: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => {
        onChange(!on);
      }}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors after:absolute after:-inset-2 after:content-[''] ${
        on ? 'bg-brand' : 'bg-[#c9d1d5]'
      }`}
    >
      <span
        aria-hidden
        className={`absolute top-1 size-5 rounded-full bg-white shadow transition-all ${
          on ? 'start-1' : 'end-1'
        }`}
      />
    </button>
  );
}

/** ⚙️ under the bell: which kinds reach the phone, and quiet hours. */
export function NotificationSettings({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  const queryClient = useQueryClient();
  const key = ['notification-prefs', phone] as const;
  const q = useQuery({
    queryKey: key,
    queryFn: () => getNotificationPrefs(phone),
    enabled: open && Boolean(phone),
    retry: false,
  });
  const [saving, setSaving] = useState(false);
  const prefs = q.data;

  const save = async (next: NotificationPrefs) => {
    const before = prefs;
    queryClient.setQueryData(key, next);
    setSaving(true);
    try {
      queryClient.setQueryData(key, await setNotificationPrefs(phone, next));
    } catch (e) {
      queryClient.setQueryData(key, before);
      toastError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t('notifications.settings.title')}>
      {!prefs ? (
        <p className="py-6 text-center text-sm text-sub">
          {q.isError ? errorText(q.error) : t('common.loading')}
        </p>
      ) : (
        <div className="flex flex-col gap-4 pb-4" aria-busy={saving}>
          <p className="text-sm text-sub">{t('notifications.settings.hint')}</p>
          <ul className="divide-y divide-line">
            {NOTIFICATION_CATEGORIES.map((c) => {
              const on = !prefs.muted.includes(c);
              const label = t(`notifications.settings.cat.${c}`);
              return (
                <li key={c} className="flex items-center gap-3 py-3">
                  <span
                    aria-hidden
                    className="grid size-9 shrink-0 place-items-center rounded-chip text-lg"
                    style={{ background: CATEGORY_LOOK[c]?.bg }}
                  >
                    {CATEGORY_LOOK[c]?.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">{label}</span>
                    <span className="block text-xs text-sub">
                      {t(`notifications.settings.catHint.${c}`)}
                    </span>
                  </span>
                  <Switch
                    on={on}
                    label={label}
                    onChange={(v) => {
                      void save({
                        ...prefs,
                        muted: v ? prefs.muted.filter((x) => x !== c) : [...prefs.muted, c],
                      });
                    }}
                  />
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-sub">{t('notifications.settings.always')}</p>

          <section className="rounded-sheet bg-chip p-4">
            <div className="flex items-center gap-3">
              <span aria-hidden className="text-xl">
                🌙
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold">{t('notifications.settings.quiet')}</span>
                <span className="block text-xs text-sub">
                  {t('notifications.settings.quietHint')}
                </span>
              </span>
              <Switch
                on={prefs.quiet_on}
                label={t('notifications.settings.quiet')}
                onChange={(v) => {
                  void save({ ...prefs, quiet_on: v });
                }}
              />
            </div>
            {prefs.quiet_on ? (
              <div className="mt-3 grid grid-cols-2 gap-2">
                {(['quiet_from', 'quiet_to'] as const).map((k) => (
                  <label key={k} className="flex flex-col gap-1 text-xs font-semibold text-sub">
                    {t(`notifications.settings.${k}`)}
                    <select
                      value={prefs[k] - (prefs[k] % 60)}
                      onChange={(e) => {
                        void save({ ...prefs, [k]: Number(e.target.value) });
                      }}
                      className="h-11 rounded-chip border border-line bg-surface px-3 text-[16px] font-bold text-ink tabular-nums"
                    >
                      {HOURS.map((m) => (
                        <option key={m} value={m}>
                          {hhmm(m)}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            ) : null}
          </section>
        </div>
      )}
    </Sheet>
  );
}
