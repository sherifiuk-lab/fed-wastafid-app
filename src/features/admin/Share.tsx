import { useTranslation } from 'react-i18next';
import { formatCount } from '@/lib/format';

/** «19% (98 من 508)», as a bar. */
export function Share({ label, n, of }: { label: string; n: number; of: number }) {
  const { t } = useTranslation();
  const p = of > 0 ? Math.round((n / of) * 100) : null;
  return (
    <div>
      <p className="flex justify-between gap-2 text-sm">
        <span>{label}</span>
        <span className="font-bold tabular-nums">
          {p === null
            ? t('admin.back.early')
            : t('admin.back.share', { p, n: formatCount(n), of: formatCount(of) })}
        </span>
      </p>
      <span aria-hidden className="mt-1 block h-2 overflow-hidden rounded-pill bg-chip">
        <span
          className="block h-full rounded-pill bg-air"
          style={{ width: `${String(p ?? 0)}%` }}
        />
      </span>
    </div>
  );
}
