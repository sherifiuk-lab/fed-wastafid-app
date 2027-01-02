import { useTranslation } from 'react-i18next';
import { NavLink, useParams } from 'react-router';
import { usePoints } from '@/features/account/queries';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { CouponsTab } from './CouponsTab';
import { DrawTab } from './DrawTab';
import { LeadersTab } from './LeadersTab';
import { MyCashPrizes } from './MyCashPrizes';
import { PrizesTab } from './PrizesTab';
import { useDrawsOverview, useServerNow } from './queries';
import { pickDefault } from './status';

const tabClass =
  'flex min-h-tap flex-1 items-center justify-center border-b-2 border-transparent text-sm font-semibold text-sub aria-[current=page]:border-ink aria-[current=page]:text-ink';

export type RewardsTab = 'prizes' | 'draw' | 'coupons' | 'leaders';

/** «الجوايز»: prizes, the draw (HANDOFF §3.5), coupons and the month's leaders. */
export function RewardsPage({ tab }: { tab: RewardsTab }) {
  const { t } = useTranslation();
  const { rewardId } = useParams();
  const signedIn = useSession((s) => Boolean(s.account));
  const balance = usePoints();
  const overview = useDrawsOverview();
  const now = useServerNow(overview.data?.clockOffset ?? 0);

  const items = overview.data?.items ?? [];
  const selectedId = rewardId ?? pickDefault(items)?.rewardId;

  return (
    <div>
      <nav aria-label={t('rewards.tabsLabel')} className="flex border-b border-line">
        <NavLink to="/rewards" end className={tabClass}>
          {t('rewards.prizesTab')}
        </NavLink>
        <NavLink
          to={selectedId ? `/rewards/draw/${selectedId}` : '/rewards/draw'}
          className={tabClass}
        >
          {t('rewards.drawTab')}
          {items.some((i) => i.status === 'counting') ? (
            <span aria-hidden className="fw-live-dot ms-1.5 size-2 rounded-full bg-live" />
          ) : null}
        </NavLink>
        <NavLink to="/rewards/coupons" className={tabClass}>
          {t('coupons.tab')}
        </NavLink>
        <NavLink to="/rewards/leaders" className={tabClass}>
          {t('leaders.tab')}
        </NavLink>
      </nav>
      {signedIn && (tab === 'prizes' || tab === 'draw') ? <MyCashPrizes now={now} /> : null}
      {signedIn && tab === 'prizes' ? (
        <div className="flex items-baseline justify-between ps-4 pe-4 pt-4">
          <span className="text-sm text-sub">{t('rewards.balance')}</span>
          <span className="text-2xl font-bold tabular-nums">{formatCount(balance)}</span>
        </div>
      ) : null}
      {tab === 'coupons' ? (
        <CouponsTab balance={balance} />
      ) : tab === 'leaders' ? (
        <LeadersTab />
      ) : overview.isPending ? (
        <p className="py-8 text-center text-sm text-sub">{t('rewards.loading')}</p>
      ) : tab === 'prizes' ? (
        <PrizesTab items={items} balance={balance} now={now} />
      ) : (
        <DrawTab items={items} selectedId={selectedId} balance={balance} now={now} />
      )}
    </div>
  );
}
