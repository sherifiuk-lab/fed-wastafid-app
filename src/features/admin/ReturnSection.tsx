import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getDaySettings,
  getReturnStats,
  saveDaySettings,
  STEP_KEYS,
  type DaySettings,
  type ReturnStats,
} from '@/api/dayAdmin';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { formatCount } from '@/lib/format';
import { digitsOnly } from '@/lib/phone';
import { PushPanel } from './PushPanel';
import { Share } from './Share';
import { useAdminMutation } from './useAdminMutation';

const SWITCHES = ['journey_on', 'daily_tip_on', 'push_digest_on', 'push_away_on'] as const;
const NUMBERS = [
  'push_digest_hour',
  'push_daily_max',
  'streak_bonus',
  'journey_days',
  'journey_follow',
  'journey_post',
  'journey_comment',
  'journey_story',
  'journey_draw',
  'journey_invite',
] as const;

function Numbers({ s }: { s: ReturnStats }) {
  const { t } = useTranslation();
  const day = (iso: string) =>
    new Date(`${iso}T12:00:00Z`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' });
  return (
    <div className="divide-y divide-line">
      <section className="flex flex-col gap-3 px-4 py-4">
        <Share label={t('admin.back.finished')} n={s.finished} of={s.started} />
        <p className="text-sm text-sub">
          {t('admin.back.now', { active: formatCount(s.active), started: formatCount(s.started) })}
        </p>
      </section>
      <section className="px-4 py-4">
        <h3 className="mb-2 font-bold">{t('admin.back.steps')}</h3>
        <div className="flex flex-col gap-3">
          {STEP_KEYS.map((k) => (
            <Share key={k} label={t(`admin.back.step.${k}`)} n={s.steps[k]} of={s.started} />
          ))}
        </div>
      </section>
      {s.weeks.map((w) => (
        <section key={w.from} className="flex flex-col gap-3 px-4 py-4">
          <h3 className="font-bold">
            {t('admin.back.week', { from: day(w.from), to: day(w.to), n: formatCount(w.members) })}
          </h3>
          <Share label={t('admin.back.nextDay')} n={w.next_day} of={w.next_of} />
          <Share label={t('admin.back.later')} n={w.later} of={w.later_of} />
        </section>
      ))}
    </div>
  );
}

function Form({ initial }: { initial: DaySettings }) {
  const { t } = useTranslation();
  const [v, setV] = useState(initial);
  const save = useAdminMutation(saveDaySettings, t('admin.saved'));
  return (
    <form
      noValidate
      className="flex flex-col gap-3 border-b border-line px-4 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate({ ...v, push_digest_hour: Math.min(23, v.push_digest_hour) });
      }}
    >
      {SWITCHES.map((k) => (
        <label key={k} className="flex min-h-11 items-center gap-3 text-sm font-bold">
          <input
            type="checkbox"
            className="size-5 accent-brand"
            checked={v[k] === 1}
            onChange={(e) => {
              setV({ ...v, [k]: e.target.checked ? 1 : 0 });
            }}
          />
          {t(`admin.back.set.${k}`)}
        </label>
      ))}
      <p className="text-sm text-sub">{t('admin.back.hint')}</p>
      <div className="grid grid-cols-2 gap-3">
        {NUMBERS.map((k) => (
          <TextField
            key={k}
            label={t(`admin.back.set.${k}`)}
            inputMode="numeric"
            dir="ltr"
            maxLength={4}
            value={String(v[k])}
            onChange={(e) => {
              setV({ ...v, [k]: Number(digitsOnly(e.target.value).slice(0, 4) || 0) });
            }}
          />
        ))}
      </div>
      <Button type="submit" variant="primary" size="lg" disabled={save.isPending}>
        {t('admin.back.save')}
      </Button>
    </form>
  );
}

/** «رجوع الأعضاء»: does the first week bring them back, and its settings. */
export function ReturnSection() {
  const { t } = useTranslation();
  const stats = useQuery({ queryKey: ['admin', 'return-stats'], queryFn: getReturnStats });
  const settings = useQuery({ queryKey: ['admin', 'day-settings'], queryFn: getDaySettings });
  return (
    <div>
      {stats.data ? <PushPanel members={stats.data.members} /> : null}
      {settings.data ? <Form initial={settings.data} /> : null}
      {stats.data ? (
        <Numbers s={stats.data} />
      ) : (
        <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>
      )}
    </div>
  );
}
