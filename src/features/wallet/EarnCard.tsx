import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { formatCount } from '@/lib/format';
import { useLiveSeconds } from '@/features/levels/tracker';
import { pct } from '@/features/levels/trackerMath';
import { money } from './money';
import { useWallet } from './queries';

/** «تحقيق الربح» on «شجرتي»: the wallet, or how close the member is to qualifying. */
export function EarnCard() {
  const { t } = useTranslation();
  const q = useWallet();
  const extra = useLiveSeconds();
  const w = q.data;
  if (!w) return null;
  const r = w.rules;
  const parts = [
    { k: 'points' as const, p: pct(w.points, r.min_points) },
    {
      k: 'hours' as const,
      p: pct((w.seconds ?? w.hours * 3600) + extra.level, r.min_hours * 3600),
    },
    { k: 'followers' as const, p: pct(w.followers, r.min_followers) },
  ];
  return (
    <Link
      to="/wallet"
      className="mx-4 mb-3 flex flex-col gap-2 rounded-sheet border border-gold/60 bg-gold-soft p-3.5 hover:opacity-95"
    >
      <span className="flex items-center gap-2">
        <span aria-hidden className="text-2xl">
          💰
        </span>
        <span className="flex-1 text-base font-extrabold text-gold-ink">{t('wallet.title')}</span>
        {w.balance > 0 ? (
          <span className="rounded-pill bg-surface px-3 py-1 text-sm font-extrabold text-ink tabular-nums">
            {t('wallet.egp', { v: money(w.balance) })}
          </span>
        ) : w.eligible ? (
          <span className="rounded-pill bg-brand px-3 py-1 text-xs font-extrabold text-white">
            {t('wallet.eligibleShort')}
          </span>
        ) : null}
        <span aria-hidden className="text-gold-ink">
          ‹
        </span>
      </span>
      {w.balance > 0 ? null : (
        <span className="grid grid-cols-3 gap-2">
          {parts.map((x) => (
            <span key={x.k} className="flex flex-col gap-1">
              <span className="text-[11px] font-bold text-gold-ink">
                {t(`wallet.req.${x.k}`)} {formatCount(x.p)}٪
              </span>
              <span className="block h-1.5 overflow-hidden rounded-pill bg-surface">
                <span
                  className="block h-full rounded-pill bg-brand"
                  style={{ width: `${String(x.p)}%` }}
                />
              </span>
            </span>
          ))}
        </span>
      )}
    </Link>
  );
}
