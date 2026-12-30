import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { usePoints } from '@/features/account/queries';
import { useSession } from '@/state/session';
import { FacesStrip } from './FacesStrip';
import { useRewardSummaries, useShareStats } from './queries';
import { nextRewardProgress } from './rewardProgress';

/** The way to the next prize, then faces (HANDOFF §3.2.1), flat on the page, no card. */
export function Hero() {
  const { t } = useTranslation();
  const account = useSession((s) => s.account);
  const openAuth = useSession((s) => s.openAuth);
  const points = usePoints();
  const rewards = useRewardSummaries();
  const stats = useShareStats();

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
    <section className="ps-4 pe-4 pt-4 pb-1">
      <div>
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

      <FacesStrip />
    </section>
  );
}
