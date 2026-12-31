import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import type { DrawItem } from '@/api/draws';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';

/** «مكان الانضمام» in the forms that create a prize: anywhere, or only inside a live broadcast. */
export function JoinWherePicker({
  liveOnly,
  onChange,
}: {
  liveOnly: boolean;
  onChange: (liveOnly: boolean) => void;
}) {
  const { t } = useTranslation();
  const name = useId();
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-semibold text-sub">{t('rewards.where.title')}</legend>
      <div className="grid grid-cols-2 gap-2">
        {([false, true] as const).map((live) => {
          const key = live ? 'live' : 'all';
          return (
            <label
              key={key}
              className={cn(
                'relative flex cursor-pointer flex-col gap-0.5 rounded-chip border-2 p-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink',
                live === liveOnly ? 'border-ink bg-chip' : 'border-line bg-surface',
              )}
            >
              <input
                type="radio"
                name={name}
                checked={live === liveOnly}
                aria-describedby={`${name}-${key}`}
                aria-label={t(`rewards.where.${key}`)}
                onChange={() => {
                  onChange(live);
                }}
                className="absolute end-3 top-3.5 size-4 accent-ink"
              />
              <span className="pe-6 text-sm font-bold">
                <span aria-hidden>{live ? '🔴' : '🌍'}</span> {t(`rewards.where.${key}`)}
              </span>
              <span id={`${name}-${key}`} className="text-xs text-sub">
                {t(`rewards.where.${key}Hint`)}
              </span>
            </label>
          );
        })}
      </div>
      {liveOnly ? (
        <p className="rounded-chip bg-gold-soft px-3 py-2 text-sm font-semibold text-gold-ink">
          {t('rewards.where.pin')}
        </p>
      ) : null}
    </fieldset>
  );
}

/** «للبث بس» beside a prize's other facts. */
export function LiveOnlyChip() {
  const { t } = useTranslation();
  return (
    <span className="rounded-chip bg-live-soft px-1.5 text-xs font-semibold text-danger">
      {t('rewards.where.chip')}
    </span>
  );
}

/** Instead of «انضم»: the way into the broadcast that shows the prize now, or that it has to wait. */
export function LiveOnlyJoin({ item, className }: { item: DrawItem; className?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return item.liveId ? (
    <Button
      variant="primary"
      className={className ?? ''}
      onClick={() => void navigate(`/live/${item.liveId ?? ''}`)}
    >
      {t('rewards.where.enter')}
    </Button>
  ) : (
    <p className={cn('text-sm font-semibold text-sub', className)}>{t('rewards.where.wait')}</p>
  );
}
