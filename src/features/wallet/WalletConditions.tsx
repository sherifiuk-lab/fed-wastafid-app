import { useTranslation } from 'react-i18next';
import type { Wallet } from '@/api/wallet';
import { cn } from '@/components/ui/cn';
import { Clock, Meter } from '@/features/levels/LevelBits';
import { useLiveSeconds } from '@/features/levels/tracker';
import { formatCount } from '@/lib/format';

/** «شروط تحقيق الربح»: how close this member is, on «تحقيق الربح» and on «الميزانية». */
export function WalletConditions({ wallet: w }: { wallet: Wallet }) {
  const { t } = useTranslation();
  const extra = useLiveSeconds();
  const r = w.rules;
  // The 30 days in seconds plus what this device counted since: ticks without asking the server.
  const seconds = (w.seconds ?? w.hours * 3600) + extra.level;
  return (
    <section className="mx-3 mt-3 rounded-sheet bg-surface p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-extrabold">{t('wallet.req.title')}</h2>
        <span
          className={cn(
            'rounded-pill px-2.5 py-0.5 text-xs font-extrabold',
            w.eligible ? 'bg-brand text-white' : 'bg-chip text-sub',
          )}
        >
          {w.eligible ? t('wallet.eligible') : t('wallet.notYet')}
        </span>
      </div>
      <div className="mt-3 flex flex-col gap-3">
        <Meter
          label={t('wallet.req.pointsLong')}
          value={w.points}
          goal={r.min_points}
          tone="gold"
          text={t('wallet.of', { v: formatCount(w.points), goal: formatCount(r.min_points) })}
        />
        <Meter
          label={t('wallet.req.hoursLong')}
          value={seconds / 3600}
          goal={r.min_hours}
          text={
            <>
              <Clock seconds={seconds} ticking={extra.counting} />{' '}
              {t('wallet.ofGoalHours', { goal: formatCount(r.min_hours) })}
            </>
          }
        />
        <Meter
          label={t('wallet.req.followers')}
          value={w.followers}
          goal={r.min_followers}
          tone="read"
          text={t('wallet.of', {
            v: formatCount(w.followers),
            goal: formatCount(r.min_followers),
          })}
        />
      </div>
      <p className="mt-3 text-xs text-sub">{t('wallet.req.hint')}</p>
    </section>
  );
}
