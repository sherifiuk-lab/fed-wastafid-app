import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getAdminLive, liveMissing, setAdminLive, stopLive, type AdminLive } from '@/api/live';
import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { cn } from '@/components/ui/cn';
import { relativeTime } from '@/features/notifications/relativeTime';
import { formatCount } from '@/lib/format';
import { useAdminMutation } from './useAdminMutation';

/** «البث المباشر» in the admin: on or off, the limits, this month's use, and «وقّف» for each one. */
export function LiveAdmin() {
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: ['admin', 'live'],
    queryFn: getAdminLive,
    refetchInterval: 15_000,
  });
  const missing = useQuery({ queryKey: ['admin', 'live', 'missing'], queryFn: liveMissing });
  const [stopping, setStopping] = useState<AdminLive['streams'][number] | null>(null);
  const stop = useAdminMutation((id: string) => stopLive(id), t('admin.live.stopped'));
  if (!q.data) return <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>;
  const d = q.data;
  return (
    <section aria-label={t('admin.live.title')}>
      {missing.data?.length ? (
        <p className="mx-4 mb-3 rounded-chip bg-gold-soft p-3 text-sm font-bold text-gold-ink">
          {t('admin.live.notReady', { names: missing.data.join('، ') })}
        </p>
      ) : null}
      <Settings
        key={`${String(d.on)}-${String(d.minutes)}-${String(d.viewers)}-${String(d.speakers)}`}
        data={d}
      />
      <p className="border-t border-line px-4 py-3 text-sm text-sub">
        {t('admin.live.month', { used: formatCount(d.month_used), max: formatCount(d.month_max) })}
      </p>
      {d.streams.length === 0 ? (
        <p className="py-6 text-center text-sm text-sub">{t('admin.live.none')}</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {d.streams.map((s) => (
            <li key={s.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1 text-xs text-sub">
                <p className="truncate text-sm font-bold text-ink">
                  {s.host}
                  {s.title ? ` · ${s.title}` : ''}
                </p>
                <p>
                  <bdi dir="ltr">{s.phone}</bdi> · {relativeTime(s.created_at)} ·{' '}
                  {t('admin.live.line', { minutes: s.length ?? 0, peak: s.peak })}
                </p>
                {s.reports > 0 ? (
                  <p className="font-bold text-danger">
                    {t('admin.khawater.reports', { n: formatCount(s.reports) })}
                  </p>
                ) : null}
              </div>
              {s.status !== 'ended' ? (
                <Button
                  variant="danger"
                  onClick={() => {
                    setStopping(s);
                  }}
                >
                  {t('admin.live.stop', { n: s.viewers })}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <ConfirmSheet
        open={stopping !== null}
        title={t('admin.live.stopTitle', { name: stopping?.host ?? '' })}
        confirmLabel={t('admin.live.stopNow')}
        danger
        busy={stop.isPending}
        onConfirm={() => {
          if (stopping)
            stop.mutate(stopping.id, {
              onSettled: () => {
                setStopping(null);
              },
            });
        }}
        onClose={() => {
          setStopping(null);
        }}
      />
    </section>
  );
}

function Settings({ data }: { data: AdminLive & { speakers: number } }) {
  const { t } = useTranslation();
  const [on, setOn] = useState(data.on);
  const [minutes, setMinutes] = useState(String(data.minutes));
  const [viewers, setViewers] = useState(String(data.viewers));
  const [speakers, setSpeakers] = useState(data.speakers);
  const save = useAdminMutation(
    () => setAdminLive(on, Math.round(Number(minutes)), Math.round(Number(viewers)), speakers),
    t('admin.live.saved'),
  );
  const number = (label: string, value: string, set: (v: string) => void) => (
    <label className="flex items-center justify-between gap-3 text-sm font-bold">
      {label}
      <input
        type="number"
        inputMode="numeric"
        value={value}
        onChange={(e) => {
          set(e.target.value);
        }}
        className="h-11 w-24 rounded-chip border border-line bg-surface px-3 text-center"
      />
    </label>
  );
  return (
    <form
      className="flex flex-col gap-3 border-t border-line px-4 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(undefined);
      }}
    >
      <div className="flex items-center justify-between gap-3 text-sm font-bold">
        {t('admin.live.who')}
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={t('admin.live.who')}
          onClick={() => {
            setOn(!on);
          }}
          className={cn(
            'h-9 shrink-0 rounded-pill px-4 text-sm font-extrabold',
            on ? 'bg-brand text-white' : 'bg-chip',
          )}
        >
          {on ? t('admin.live.on') : t('admin.live.off')}
        </button>
      </div>
      {number(t('admin.live.minutes'), minutes, setMinutes)}
      {number(t('admin.live.viewers'), viewers, setViewers)}
      <label className="flex items-center justify-between gap-3 text-sm font-bold">
        {t('admin.live.speakers')}
        <select
          value={speakers}
          onChange={(e) => {
            setSpeakers(Number(e.target.value));
          }}
          className="h-11 w-24 rounded-chip border border-line bg-surface px-3 text-center"
        >
          <option value={0}>{t('admin.live.speakersOff')}</option>
          <option value={1}>1</option>
          <option value={2}>2</option>
        </select>
      </label>
      <Button type="submit" variant="primary" size="lg" disabled={save.isPending}>
        {t('admin.live.save')}
      </Button>
    </form>
  );
}
