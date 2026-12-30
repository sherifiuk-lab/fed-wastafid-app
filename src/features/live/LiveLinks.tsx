import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { cn } from '@/components/ui/cn';
import { useLiveNow } from './useLive';

/** Always at the top of «شجرتي»: the numbers of my broadcasts, and of the ones I watched. */
export function LiveLinks() {
  const { t } = useTranslation();
  const canHost = useLiveNow().data?.can_host;
  const look =
    'flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-chip px-2 text-sm font-bold text-ink hover:bg-chip-hover';
  return (
    <nav aria-label={t('live.stats')} className="flex w-full max-w-sm gap-2">
      {canHost ? (
        <Link to="/my-lives" className={look}>
          <span aria-hidden>🎥</span>
          {t('live.mine')}
        </Link>
      ) : null}
      <Link to="/live-activity" className={look}>
        <span aria-hidden>📊</span>
        {t('live.activity')}
      </Link>
    </nav>
  );
}

/** The same from the top of «خواطر», in one small button. */
export function LiveStatsButton() {
  const { t } = useTranslation();
  const canHost = useLiveNow().data?.can_host;
  return (
    <Link
      to={canHost ? '/my-lives' : '/live-activity'}
      className="flex h-11 shrink-0 items-center gap-1.5 rounded-pill bg-chip px-3 text-sm font-bold text-ink hover:bg-chip-hover"
    >
      <span aria-hidden>🎥</span>
      {t(canHost ? 'live.mine' : 'live.watchedShort')}
    </Link>
  );
}

/** For who may broadcast: from one page to the other. */
export function LiveTabs({ on }: { on: 'mine' | 'activity' }) {
  const { t } = useTranslation();
  if (!useLiveNow().data?.can_host) return null;
  return (
    <nav aria-label={t('live.stats')} className="flex gap-2 border-b border-line px-4 py-3">
      {(['mine', 'activity'] as const).map((k) => (
        <Link
          key={k}
          replace
          to={k === 'mine' ? '/my-lives' : '/live-activity'}
          aria-current={k === on ? 'page' : undefined}
          className={cn(
            'grid h-11 flex-1 place-items-center rounded-pill text-sm font-bold',
            k === on ? 'bg-ink text-on-ink' : 'bg-chip text-ink hover:bg-chip-hover',
          )}
        >
          {t(`live.${k}`)}
        </Link>
      ))}
    </nav>
  );
}
