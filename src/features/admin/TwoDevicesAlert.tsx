import { useTranslation } from 'react-i18next';
import type { TwoDevices } from '@/api/devices';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { relativeTime } from '@/features/notifications/relativeTime';
import { formatCount } from '@/lib/format';
import { useTwoDevices } from './useTwoDevices';

/**
 * On top of «المستويات»: members on two devices. Red: their time is not counted now, and
 * freeing the device fixes it. Yellow: still counted on the first device.
 */
export function TwoDevicesAlert({ onFree }: { onFree: (m: TwoDevices) => void }) {
  const { t } = useTranslation();
  const items = useTwoDevices().data ?? [];
  if (items.length === 0) return null;
  const stopped = items.filter((m) => m.stopped);
  const both = items.filter((m) => !m.stopped);

  const list = (rows: TwoDevices[], red: boolean) => (
    <ul className="mt-2 flex flex-col gap-2">
      {rows.map((m) => (
        <li key={m.phone} className="flex items-center gap-3 rounded-chip bg-surface p-3">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold">
              {m.name}{' '}
              <bdi dir="ltr" className="text-xs font-normal text-sub">
                {m.phone}
              </bdi>
            </span>
            <span className="block text-xs text-sub">
              {t('admin.twoDevices.devices', {
                bound: t(`admin.devices.kinds.${m.bound_kind ?? 'unknown'}`),
                other: t(`admin.devices.kinds.${m.other_kind}`),
                time: relativeTime(m.other_at),
              })}
            </span>
            <span className={cn('block text-xs font-bold', red ? 'text-danger' : 'text-gold-ink')}>
              {m.counted_at
                ? t('admin.twoDevices.lastCounted', { time: relativeTime(m.counted_at) })
                : t('admin.twoDevices.neverCounted')}
            </span>
          </span>
          <Button
            {...(red ? { variant: 'primary' as const } : {})}
            onClick={() => {
              onFree(m);
            }}
          >
            {t('admin.levels.freeDevice')}
          </Button>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      {stopped.length ? (
        <section
          aria-labelledby="two-devices-stopped"
          className="rounded-sheet border-2 border-danger bg-live-soft p-4"
        >
          <h3 id="two-devices-stopped" className="text-base font-extrabold text-danger">
            🚨 {t('admin.twoDevices.stoppedTitle', { n: formatCount(stopped.length) })}
          </h3>
          <p className="mt-1 text-xs">{t('admin.twoDevices.stoppedHint')}</p>
          {list(stopped, true)}
        </section>
      ) : null}
      {both.length ? (
        <details className="rounded-sheet border border-gold bg-gold-soft p-4">
          <summary className="cursor-pointer text-sm font-extrabold text-gold-ink">
            {t('admin.twoDevices.bothTitle', { n: formatCount(both.length) })}
          </summary>
          <p className="mt-1 text-xs text-gold-ink">{t('admin.twoDevices.bothHint')}</p>
          {list(both, false)}
        </details>
      ) : null}
    </>
  );
}
