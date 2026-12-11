import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cheerBirthdays, setBirthdayWish, type MyBirthday } from '@/api/birthday';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { shareOrDownload } from '@/features/rewards/certificate';
import { formatCount } from '@/lib/format';
import { useStreak } from '@/features/engagement/streak';
import { useSession } from '@/state/session';
import { renderBirthdayCard } from './card';
import { birthdayKeys } from './queries';

/** On the day: the greeting and the card to share. The week before: a countdown. */
export function BirthdayHero({ data }: { data: MyBirthday }) {
  const { t } = useTranslation();
  const account = useSession((s) => s.account);
  const [busy, setBusy] = useState(false);
  // The one streak (daily check-in), the same number as on Home.
  const streak = useStreak((s) => s.days);
  if (data.days_left === null || data.days_left > 7 || !account) return null;
  if (data.days_left > 0)
    return (
      <section className="rounded-chip bg-gold-soft p-3 text-center text-gold-ink">
        <p className="text-base font-bold">
          {t('birthday.countdown', { count: formatCount(data.days_left) })}
        </p>
        <p className="mt-1 text-xs">{t('birthday.countdownHint')}</p>
      </section>
    );
  const share = async () => {
    setBusy(true);
    try {
      const blob = await renderBirthdayCard(t, {
        name: account.name,
        avatar: typeof account.avatar === 'string' ? account.avatar : '',
        totalDays: data.total_days,
        streak: streak ?? data.streak,
      });
      if ((await shareOrDownload(blob, 'birthday-card.png')) === 'downloaded')
        toast(t('birthday.cardSaved'));
    } catch {
      toastError(t('errors.generic'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="rounded-chip bg-gold-soft p-3 text-center text-gold-ink">
      <p className="text-lg font-bold">{t('birthday.todayHero')}</p>
      <p className="mt-1 text-xs">{t('birthday.todayHeroHint')}</p>
      <Button
        variant="primary"
        className="mt-3"
        disabled={busy}
        onClick={() => {
          void share();
        }}
      >
        {t('birthday.cardButton')}
      </Button>
    </section>
  );
}

/** «مواليد النهارده»: how many share today's birthday (10 or more), and one cheer a day. */
export function BornToday({ data }: { data: MyBirthday }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone);
  const [cheers, setCheers] = useState<number | null>(null);
  const [done, setDone] = useState(data.cheered);
  if (data.born_today === null || !phone) return null;
  const mine = data.days_left === 0;
  const cheer = async () => {
    try {
      setCheers(await cheerBirthdays(phone));
      setDone(true);
      void queryClient.invalidateQueries({ queryKey: birthdayKeys.mine(phone) });
    } catch (e) {
      toastError(errorText(e));
    }
  };
  return (
    <section className="rounded-chip bg-chip p-3">
      <h3 className="text-sm font-bold">{t('birthday.bornTodayTitle')}</h3>
      <p className="mt-1 text-sm">
        {mine
          ? t('birthday.bornTodayMine', { count: formatCount(Math.max(0, data.born_today - 1)) })
          : t('birthday.bornToday', { count: formatCount(data.born_today) })}
      </p>
      <p className="mt-1 text-xs text-sub">
        {t('birthday.cheersCount', { count: formatCount(cheers ?? data.cheers_today) })}
      </p>
      {mine ? null : (
        <Button
          className="mt-2"
          disabled={done}
          onClick={() => {
            void cheer();
          }}
        >
          {done ? t('birthday.cheered') : t('birthday.cheerButton')}
        </Button>
      )}
    </section>
  );
}

export function Challenge({ data }: { data: MyBirthday }) {
  const { t } = useTranslation();
  const target = Math.max(1, data.challenge_target);
  const days = Math.min(data.month_days, target);
  return (
    <section className="rounded-chip bg-chip p-3">
      <div className="flex items-baseline justify-between text-sm font-bold">
        <h3>{t('birthday.challengeTitle')}</h3>
        <span className="tabular-nums">
          {t('birthday.challengeProgress', {
            days: formatCount(days),
            target: formatCount(target),
          })}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={t('birthday.challengeTitle')}
        aria-valuemin={0}
        aria-valuemax={target}
        aria-valuenow={days}
        className="mt-2 flex h-3 overflow-hidden rounded-pill bg-line"
      >
        <div
          className="h-full rounded-pill bg-gold"
          style={{ width: `${String(Math.round((days / target) * 100))}%` }}
        />
      </div>
      <p className="mt-2 text-xs text-sub">
        {data.challenge_done
          ? t('birthday.challengeDone')
          : t('birthday.challengeHint', { target: formatCount(target) })}
        {data.challenge_months > 0
          ? ` · ${t('birthday.challengeMonths', { count: formatCount(data.challenge_months) })}`
          : ''}
      </p>
    </section>
  );
}

export function Wish({ data }: { data: MyBirthday }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone);
  const [wish, setWish] = useState(data.wish);
  const [saving, setSaving] = useState(false);
  if (!phone) return null;
  const save = async () => {
    setSaving(true);
    try {
      setWish(await setBirthdayWish(phone, wish));
      toast(t('birthday.wishSaved'));
      void queryClient.invalidateQueries({ queryKey: birthdayKeys.mine(phone) });
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="flex flex-col gap-2 rounded-chip bg-chip p-3">
      <h3 className="text-sm font-bold">{t('birthday.wishTitle')}</h3>
      <TextField
        label={t('birthday.wishLabel')}
        hint={t('birthday.wishHint')}
        maxLength={80}
        value={wish}
        onChange={(e) => {
          setWish(e.target.value);
        }}
      />
      <Button
        disabled={saving || wish.trim() === data.wish}
        onClick={() => {
          void save();
        }}
      >
        {saving ? t('common.saving') : t('birthday.wishSave')}
      </Button>
    </section>
  );
}
