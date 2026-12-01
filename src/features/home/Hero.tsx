import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/Button';
import { usePoints } from '@/features/account/queries';
import { firstName, formatCompact, formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { useTree } from '@/state/tree';
import { useOnline } from './online';
import { useStreak } from '@/features/engagement/streak';
import { useCommunityStats, useRewardSummaries, useShareStats } from './queries';
import { nextRewardProgress } from './rewardProgress';

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-0.5 py-3">
      <span className="text-xl font-bold tabular-nums">{formatCount(value)}</span>
      <span className="text-xs text-sub">{label}</span>
    </div>
  );
}

/** Balance block (HANDOFF §3.2.1), flat on the page, no card. */
export function Hero() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const account = useSession((s) => s.account);
  const openAuth = useSession((s) => s.openAuth);
  const points = usePoints();
  const rewards = useRewardSummaries();
  const stats = useShareStats();
  const community = useCommunityStats().data;
  const online = useOnline((s) => s.count);
  const streak = useStreak((s) => s.days);
  const localSent = useTree((s) => s.contacts.filter((c) => c.adminSentAt).length);

  if (!account) {
    return (
      <section className="flex flex-col gap-3 ps-4 pe-4 py-6">
        <h2 className="text-xl font-bold">{t('home.guestTitle')}</h2>
        <p className="text-sm text-sub">{t('home.guestBody')}</p>
        <Button
          variant="primary"
          className="self-start"
          onClick={() => openAuth({ mode: 'signup' })}
        >
          {t('home.guestCta')}
        </Button>
      </section>
    );
  }

  const progress = nextRewardProgress(points, rewards.data ?? []);
  const s = stats.data;

  return (
    <section className="ps-4 pe-4 pt-5 pb-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm text-sub">
        <p className="shrink-0">{t('home.hello', { name: firstName(account.name) })}</p>
        {community || online ? (
          <p className="ms-auto tabular-nums">
            {[
              online ? t('home.online', { online: formatCompact(online) }) : null,
              community
                ? t('home.community', {
                    members: formatCompact(community.members),
                    registered: formatCompact(community.registered),
                    visitors: formatCompact(community.visitors),
                  })
                : null,
            ]
              .filter(Boolean)
              .join(' - ')}
          </p>
        ) : null}
      </div>
      <div className="flex items-end justify-between gap-3">
        <p className="text-3xl leading-tight font-bold tabular-nums">{formatCount(points)}</p>
        <div className="flex items-center gap-2">
          {streak ? (
            <span
              className="inline-flex h-9 items-center gap-1 rounded-pill bg-gold-soft px-3 text-sm font-bold text-gold-ink tabular-nums"
              title={t('streak.label', { days: streak })}
              aria-label={t('streak.label', { days: streak })}
            >
              <span aria-hidden>🔥</span>
              {formatCount(streak)}
            </span>
          ) : null}
          <Button onClick={() => void navigate('/rewards')}>{t('home.rewardsButton')}</Button>
        </div>
      </div>

      <div className="mt-3">
        <div
          role="progressbar"
          aria-label={t('home.rewardProgress')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress.percent)}
          className="flex h-1.5 overflow-hidden rounded-pill bg-chip"
        >
          <div
            className="h-full rounded-pill bg-gold"
            style={{ width: `${String(progress.percent)}%` }}
          />
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-sub">
          <span className="min-w-0 truncate">
            {progress.state === 'next'
              ? t('home.nextReward', { count: progress.remaining, title: progress.title })
              : progress.state === 'all'
                ? t('home.allRewards')
                : t('home.noRewards')}
          </span>
          {s ? (
            <span className="shrink-0 tabular-nums">
              {t('home.todayPoints', { today: s.pointsToday, cap: s.dailyCap })}
            </span>
          ) : null}
        </div>
      </div>

      <div className="mt-2 flex divide-x divide-line">
        <Stat value={Math.max(s?.sentToAdmin ?? 0, localSent)} label={t('home.statSent')} />
        <Stat value={s?.opensTotal ?? 0} label={t('home.statOpens')} />
        <Stat value={s?.signups ?? 0} label={t('home.statSignups')} />
      </div>
    </section>
  );
}
