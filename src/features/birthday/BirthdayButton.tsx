import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setMyBirthday, type BirthdayStats, type MyBirthday } from '@/api/birthday';
import { CakeIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { queryKeys } from '@/features/account/queries';
import { useErrorText } from '@/features/account/useErrorText';
import { useSourceOff } from '@/features/points/sources';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { isValidBirthday, monthName, MONTHS } from './date';
import { useStreak } from '@/features/engagement/streak';
import { Clock } from '@/features/levels/LevelBits';
import { useLevelLive } from '@/features/levels/tracker';
import { selectSeconds, usePresence } from './presence';
import { percent, wholeMinutes } from './presenceMath';
import { birthdayKeys, useBirthdayStats, useMyBirthday } from './queries';
import { BirthdayHero, BornToday, Challenge, Wish } from './Extras';
import { Badges, Board, Friends, Prefs, WeekStrip } from './Sections';
import { useBirthdayUi } from './ui';

const BUTTON =
  "relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-pill bg-brand-dark ps-2.5 pe-3 text-sm font-bold text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white after:absolute after:-inset-1 after:content-['']";

/**
 * Header button + the «ميلادي» sheet: set the birthday once, then follow the daily presence.
 * `round`: only its picture, for the top of «الرئيسية».
 */
export function BirthdayButton({ round = false }: { round?: boolean }) {
  const { t } = useTranslation();
  const signedIn = useSession((s) => Boolean(s.account));
  const open = useBirthdayUi((s) => s.open);
  const setOpen = useBirthdayUi((s) => s.setOpen);
  const query = useMyBirthday();
  // Hidden until the server answers, and while the admin has switched the feature off.
  if (!signedIn || !query.data?.enabled) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
        aria-label={t('birthday.button')}
        className={
          round
            ? 'grid size-11 shrink-0 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20'
            : BUTTON
        }
      >
        <CakeIcon size={round ? 21 : 16} />
        {round ? null : t('birthday.button')}
      </button>
      <Sheet open={open} onOpenChange={setOpen} title={t('birthday.title')}>
        <Body />
      </Sheet>
    </>
  );
}

function Body() {
  const { t } = useTranslation();
  const query = useMyBirthday();
  if (query.isPending) return <p className="pb-4 text-sm text-sub">{t('common.loading')}</p>;
  if (query.isError)
    return (
      <div className="flex flex-col gap-3 pb-4 text-center">
        <p className="text-sm text-sub">{t('errors.generic')}</p>
        <Button
          onClick={() => {
            void query.refetch();
          }}
        >
          {t('common.retry')}
        </Button>
      </div>
    );
  return query.data.set ? <Overview data={query.data} /> : <SetupForm />;
}

function SetupForm() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const account = useSession((s) => s.account);
  const update = useSession((s) => s.update);
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState<'date' | 'year' | 'agree' | null>(null);
  const [saving, setSaving] = useState(false);
  const sourceOff = useSourceOff();

  const submit = async () => {
    if (!account) return;
    const d = Number(day);
    const m = Number(month);
    const y = year.trim() === '' ? null : Number(year);
    const thisYear = new Date().getFullYear();
    if (!day || !month || !isValidBirthday(d, m, null, thisYear)) {
      setError('date');
      return;
    }
    if (!isValidBirthday(d, m, y, thisYear)) {
      setError('year');
      return;
    }
    if (!agree) {
      setError('agree');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const r = await setMyBirthday(account.phone, d, m, y);
      update({ points: r.points });
      queryClient.setQueryData(queryKeys.points(account.phone), r.points);
      await queryClient.invalidateQueries({ queryKey: birthdayKeys.mine(account.phone) });
      if (sourceOff('birthday')) toast(t('birthday.savedNoPoints'));
      else toast(t('birthday.saved', { points: formatCount(r.awarded) }));
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-4 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p className="text-sm text-sub">{t('birthday.setupBody')}</p>
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label={t('birthday.day')}
          placeholder={t('birthday.chooseDay')}
          options={Array.from({ length: 31 }, (_, i) => String(i + 1))}
          value={day}
          onChange={(e) => {
            setDay(e.target.value);
            setError(null);
          }}
        />
        <SelectField
          label={t('birthday.month')}
          placeholder={t('birthday.chooseMonth')}
          options={MONTHS.map((name, i) => ({ value: String(i + 1), label: name }))}
          value={month}
          onChange={(e) => {
            setMonth(e.target.value);
            setError(null);
          }}
        />
      </div>
      {error === 'date' ? (
        <p role="alert" className="-mt-2 text-xs font-semibold text-danger">
          {t('birthday.errors.date')}
        </p>
      ) : null}
      <TextField
        label={`${t('birthday.year')} ${t('common.optional')}`}
        hint={t('birthday.yearHint')}
        inputMode="numeric"
        maxLength={4}
        value={year}
        error={error === 'year' ? t('birthday.errors.year') : undefined}
        onChange={(e) => {
          setYear(e.target.value.replace(/\D/g, ''));
          setError(null);
        }}
      />
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={agree}
          className="mt-0.5 size-5 shrink-0"
          onChange={(e) => {
            setAgree(e.target.checked);
            setError(null);
          }}
        />
        <span>{t('birthday.agree')}</span>
      </label>
      {error === 'agree' ? (
        <p role="alert" className="-mt-2 text-xs font-semibold text-danger">
          {t('birthday.errors.agree')}
        </p>
      ) : null}
      <p className="rounded-chip bg-chip p-3 text-xs text-sub">{t('birthday.noPromise')}</p>
      <Button type="submit" variant="primary" size="lg" block disabled={saving}>
        {saving ? t('common.saving') : t('birthday.saveButton')}
      </Button>
    </form>
  );
}

function Overview({ data }: { data: MyBirthday }) {
  const { t } = useTranslation();
  const seconds = usePresence(selectSeconds);
  const required = usePresence((s) => s.required);
  const counted = usePresence((s) => s.counted);
  // The one streak (daily check-in), the same number as on Home.
  const streak = useStreak((s) => s.days) ?? 0;
  const blocked = usePresence((s) => s.blocked);
  const counting = useLevelLive((s) => s.counting);
  const stats = useBirthdayStats(true);

  const minutes = wholeMinutes(seconds);
  const needMinutes = Math.round(required / 60);
  const done = counted || seconds >= required;

  return (
    <div className="flex flex-col gap-4 pb-2">
      <BirthdayHero data={data} />
      <p className="text-center text-base font-bold">
        {data.day && data.month
          ? data.days_left === 0
            ? t('birthday.todayIsIt')
            : t('birthday.daysLeft', {
                count: formatCount(data.days_left ?? 0),
                date: `${formatCount(data.day)} ${monthName(data.month)}`,
              })
          : null}
      </p>

      <section className="rounded-chip bg-chip p-3">
        <div className="flex items-baseline justify-between text-sm font-bold">
          <h3>{t('birthday.todayTitle')}</h3>
          <span className="tabular-nums">
            <Clock seconds={Math.min(seconds, required)} ticking={counting && !done && !blocked} />{' '}
            {t('birthday.ofGoalMinutes', { total: formatCount(needMinutes) })}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={t('birthday.todayTitle')}
          aria-valuemin={0}
          aria-valuemax={needMinutes}
          aria-valuenow={Math.min(minutes, needMinutes)}
          className="mt-2 flex h-3 overflow-hidden rounded-pill bg-line"
        >
          <div
            className="h-full rounded-pill bg-brand"
            style={{ width: `${String(percent(seconds, required))}%` }}
          />
        </div>
        <p className="mt-2 text-xs text-sub">
          {blocked
            ? t('birthday.blocked')
            : done
              ? t('birthday.counted')
              : t('birthday.remaining', { count: formatCount(Math.max(1, needMinutes - minutes)) })}
        </p>
        <p className="mt-1 text-xs text-sub">
          {t('birthday.streak', { days: formatCount(streak) })} ·{' '}
          {t('birthday.totalDays', { days: formatCount(data.total_days) })}
        </p>
        <p className="mt-1 text-xs text-sub">
          {data.freeze_available ? t('birthday.freezeAvailable') : t('birthday.freezeUsed')}
        </p>
        <WeekStrip week={data.week} />
      </section>

      <Challenge data={data} />
      <Badges totalDays={data.total_days} />
      <BornToday data={data} />
      <Board />
      <Friends />
      <Community stats={stats.data} />
      <Wish data={data} />
      <Prefs data={data} />

      <p className="rounded-chip bg-chip p-3 text-xs text-sub">{t('birthday.noPromise')}</p>
    </div>
  );
}

function Community({ stats }: { stats: BirthdayStats | undefined }) {
  const { t } = useTranslation();
  const governorate = useSession((s) => s.account?.governorate ?? '');
  if (!stats) return null;
  const list = (items: BirthdayStats['top_dates']) => (
    <ul className="mt-1 flex flex-col gap-1 text-sm">
      {items.map((d) => (
        <li key={`${String(d.month)}-${String(d.day)}`} className="flex justify-between">
          <span>{`${formatCount(d.day)} ${monthName(d.month)}`}</span>
          <span className="tabular-nums text-sub">{formatCount(d.count)}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <section className="rounded-chip bg-chip p-3">
      <h3 className="text-sm font-bold">{t('birthday.communityTitle')}</h3>
      <p className="mt-1 text-sm">
        {t('birthday.registered', { count: formatCount(stats.registered) })}
      </p>
      {stats.counted_today !== null ? (
        <p className="text-sm">
          {t('birthday.countedToday', { count: formatCount(stats.counted_today) })}
        </p>
      ) : null}
      <p className="text-sm">
        {stats.my_date_count !== null
          ? t('birthday.myDate', { count: formatCount(stats.my_date_count) })
          : t('birthday.myDateFew')}
      </p>
      {stats.top_dates.length > 0 ? (
        <div className="mt-2">
          <h4 className="text-xs font-bold text-sub">{t('birthday.topDates')}</h4>
          {list(stats.top_dates)}
        </div>
      ) : null}
      {stats.governorate_top.length > 0 ? (
        <div className="mt-2">
          <h4 className="text-xs font-bold text-sub">
            {t('birthday.topDatesIn', { name: governorate })}
          </h4>
          {list(stats.governorate_top)}
        </div>
      ) : null}
      <p className="mt-2 text-xs text-sub">{t('birthday.privacyNote')}</p>
    </section>
  );
}
