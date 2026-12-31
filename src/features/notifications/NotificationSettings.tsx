import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getNotificationPrefs,
  setNotificationPrefs,
  type NotificationPrefs,
} from '@/api/notifications';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { useSession } from '@/state/session';
import { CATEGORY_LOOK, hhmm, hour12 } from './categories';
import { pushState, turnOffPush, turnOnPush } from './push';
import { IphoneSteps } from './PushAsk';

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
        on ? 'bg-brand' : 'bg-white/25'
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

/** What may ring at once. «البث المباشر» was part of following: off there is off here too. */
const NOW: { key: 'posts' | 'draws' | 'live'; also?: string }[] = [
  { key: 'posts' },
  { key: 'draws' },
  { key: 'live', also: 'follows' },
];

const mute = (muted: string[], key: string, on: boolean, also?: string) =>
  on ? muted.filter((x) => x !== key && x !== also) : [...muted, key];

function Choice({
  icon,
  bg,
  label,
  hint,
  on,
  onChange,
}: {
  icon: string;
  bg?: string | undefined;
  label: string;
  hint: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <li className="flex items-center gap-3 py-3">
      <span
        aria-hidden
        className="grid size-9 shrink-0 place-items-center rounded-chip text-lg"
        style={{ background: bg }}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold">{label}</span>
        <span className="block text-xs text-sub">{hint}</span>
      </span>
      <Switch on={on} label={label} onChange={onChange} />
    </li>
  );
}

/** Notifications on this very phone; the steps for an iPhone that has none yet. */
function DeviceSwitch() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ['push-state'], queryFn: pushState, staleTime: 0 });
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState(false);
  const state = q.data;
  if (!state || state === 'none') return null;
  const change = async (on: boolean) => {
    if (busy) return;
    if (state === 'install') {
      setSteps((s) => !s);
      return;
    }
    setBusy(true);
    try {
      if (!on) await turnOffPush();
      else if (!(await turnOnPush())) toast(t('push.refused'));
    } catch {
      toast(t('push.failed'));
    } finally {
      setBusy(false);
      await queryClient.invalidateQueries({ queryKey: ['push-state'] });
    }
  };
  return (
    <section className="rounded-sheet bg-chip p-4">
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold">{t('push.device')}</span>
          <span className="block text-xs text-sub">{t(`push.state.${state}`)}</span>
        </span>
        {state === 'blocked' ? null : (
          <Switch
            on={state === 'on'}
            label={t('push.device')}
            onChange={(v) => {
              void change(v);
            }}
          />
        )}
      </div>
      {steps ? (
        <div className="mt-3">
          <IphoneSteps />
        </div>
      ) : null}
    </section>
  );
}

/** ⚙️ under the bell: this phone, what rings at once, the day's message, and quiet hours. */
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
          <DeviceSwitch />
          <div>
            <h3 className="text-sm font-bold text-sub">{t('notifications.settings.now')}</h3>
            <ul className="divide-y divide-line">
              {NOW.map(({ key: c, also }) => (
                <Choice
                  key={c}
                  icon={c === 'live' ? '🔴' : (CATEGORY_LOOK[c]?.icon ?? '')}
                  bg={CATEGORY_LOOK[c === 'live' ? 'follows' : c]?.bg}
                  label={t(`notifications.settings.cat.${c}`)}
                  hint={t(`notifications.settings.catHint.${c}`)}
                  on={!prefs.muted.includes(c) && !(also && prefs.muted.includes(also))}
                  onChange={(v) => {
                    void save({ ...prefs, muted: mute(prefs.muted, c, v, also) });
                  }}
                />
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-sm font-bold text-sub">{t('notifications.settings.together')}</h3>
            <ul>
              <Choice
                icon="🌳"
                bg={CATEGORY_LOOK.follows?.bg}
                label={t('notifications.settings.cat.digest')}
                hint={t('notifications.settings.catHint.digest', {
                  hour: hour12(prefs.digest_hour),
                })}
                on={!prefs.muted.includes('digest')}
                onChange={(v) => {
                  void save({ ...prefs, muted: mute(prefs.muted, 'digest', v) });
                }}
              />
            </ul>
          </div>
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
                      className="h-11 rounded-chip border border-line bg-surface px-3 fs-16 font-bold text-ink tabular-nums"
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
