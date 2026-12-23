import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { formatCount } from '@/lib/format';
import { useMyLevel } from './queries';

/** The member's level next to their rank on «شجرتي»; opens it in «الميزانية». */
export function LevelChip() {
  const { t } = useTranslation();
  const d = useMyLevel().data;
  if (!d?.enabled || !d.level) return null;
  return (
    <Link
      to="/budget?tab=level"
      className="flex items-center gap-1 rounded-pill bg-read-soft px-3 py-1 text-sm font-bold text-read hover:opacity-90"
    >
      <span aria-hidden>{d.level.emoji}</span>
      {t('levels.levelN', { n: formatCount(d.level.level), name: d.level.name })}
      <span aria-hidden>‹</span>
    </Link>
  );
}
