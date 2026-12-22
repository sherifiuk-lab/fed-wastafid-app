import { useTranslation } from 'react-i18next';
import { cn } from '@/components/ui/cn';
import { badgeOf } from './badges';

/** 🌱 / 💎 / 🔥 / 👑 / ⭐ next to a member's name. */
export function MemberBadge({
  badge,
  full = false,
  className,
}: {
  badge: string | null | undefined;
  /** With the label («⭐ نجم المحافظة»), not just the emoji. */
  full?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const b = badgeOf(badge);
  if (!b) return null;
  const label = t(`badges.${b.key}`);
  return (
    <span
      title={label}
      className={cn(
        // `relative` keeps the hidden label inside: without it, it escaped sideways lists and made
        // the whole page thousands of pixels wide (a white page when swiped).
        'relative inline-flex shrink-0 items-center gap-1 rounded-pill align-middle font-bold',
        full ? 'px-2.5 py-0.5 text-xs' : 'px-1.5 text-[11px]',
        className,
      )}
      style={{ background: b.bg, color: b.fg }}
    >
      <span aria-hidden>{b.emoji}</span>
      {full ? label : <span className="sr-only">{label}</span>}
    </span>
  );
}
