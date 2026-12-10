import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { formatCount } from '@/lib/format';
import { useMyLevel } from './queries';
import { pct } from './trackerMath';

/** «مستواك» on «شجرتي»: the level, and how close the next one is. */
export function LevelCard() {
  const { t } = useTranslation();
  const q = useMyLevel();
  const d = q.data;
  if (!d?.enabled || !d.level) return null;
  const next = d.next;
  const progress = next
    ? Math.min(pct(d.hours, next.min_hours), pct(d.followers, next.min_followers))
    : 100;
  return (
    <Link
      to="/level"
      className="mx-4 my-3 flex items-center gap-3 rounded-sheet bg-gradient-to-l from-brand to-brand-dark p-3.5 text-white shadow-sm hover:opacity-95"
    >
      <span
        aria-hidden
        className="grid size-14 shrink-0 place-items-center rounded-full bg-white/15 text-3xl ring-2 ring-gold"
      >
        {d.level.emoji}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs opacity-90">{t('levels.title')}</span>
        <span className="block text-lg font-extrabold">
          {t('levels.levelN', { n: formatCount(d.level.level), name: d.level.name })}
        </span>
        <span
          role="progressbar"
          aria-label={t('levels.toNext')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          className="mt-1.5 block h-1.5 overflow-hidden rounded-pill bg-white/25"
        >
          <span
            className="block h-full rounded-pill bg-gold"
            style={{ width: `${String(progress)}%` }}
          />
        </span>
        <span className="mt-1 block text-[11px] opacity-90">
          {next
            ? t('levels.cardNext', { emoji: next.emoji, name: next.name, p: formatCount(progress) })
            : t('levels.top')}
        </span>
      </span>
      <span aria-hidden className="text-xl opacity-80">
        ‹
      </span>
    </Link>
  );
}
