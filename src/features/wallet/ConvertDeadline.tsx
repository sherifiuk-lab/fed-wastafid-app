import { useTranslation } from 'react-i18next';
import type { Wallet } from '@/api/wallet';
import { formatCount } from '@/lib/format';
import { dateText } from './money';

/** Under «حوّل»: the hours are reached, until when they stay so, and what is still missing. */
export function ConvertDeadline({ wallet: w }: { wallet: Wallet }) {
  const { t } = useTranslation();
  const text = useDeadline(w);
  if (text) return <p className="mt-2 text-xs font-bold text-gold-ink">{text}</p>;
  return w.round?.expired ? (
    <p className="mt-2 text-xs font-bold text-sub">{t('wallet.round.expired')}</p>
  ) : null;
}

function useDeadline({ round, rules: r, ...w }: Wallet): string | null {
  const { t } = useTranslation();
  if (!round?.met || !round.until) return null;
  const date = dateText(round.until);
  if (w.next_convert_at) return t('wallet.round.doneWait', { date });
  const points = Math.max(0, r.min_points - w.points);
  const followers = Math.max(0, r.min_followers - w.followers);
  const missing = [
    points ? t('wallet.round.points', { n: formatCount(points) }) : '',
    followers ? t('wallet.round.followers', { n: formatCount(followers) }) : '',
  ]
    .filter(Boolean)
    .join(' و');
  const d = round.days_left ?? 0;
  if (d > 7) return t(missing ? 'wallet.round.doneShort' : 'wallet.round.done', { date, missing });
  if (d <= 0) return t(missing ? 'wallet.round.lastShort' : 'wallet.round.last', { missing });
  const n = d === 1 ? '1' : d === 2 ? '2' : '';
  return t(missing ? `wallet.round.leftShort${n}` : `wallet.round.left${n}`, {
    d: formatCount(d),
    missing,
  });
}
