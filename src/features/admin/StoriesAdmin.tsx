import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  MAX_STORY_HOURS,
  adminHideStory,
  adminPinStory,
  getAdminStories,
  getStorySettings,
  setStoryHours,
  type AdminStoriesFilter,
  type StorySettings,
} from '@/api/stories';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { relativeTime } from '@/features/notifications/relativeTime';
import { formatCount } from '@/lib/format';
import { useAdminMutation } from './useAdminMutation';

/** «الحالات» in the admin: how long they stay, up to 3 pins, reported / recent / hidden. */
export function StoriesAdmin() {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<AdminStoriesFilter>('reported');
  const q = useQuery({
    queryKey: ['admin', 'stories', filter],
    queryFn: () => getAdminStories(filter),
  });
  const hide = useAdminMutation(
    ({ id, hide: h }: { id: string; hide: boolean }) => adminHideStory(id, h),
    ({ hide: h }) => t(h ? 'admin.khawater.hiddenDone' : 'admin.khawater.shownDone'),
  );
  const pin = useAdminMutation(
    ({ id, pin: p }: { id: string; pin: boolean }) => adminPinStory(id, p),
    ({ pin: p }) =>
      t(p ? 'admin.khawater.stories.pinnedDone' : 'admin.khawater.stories.unpinnedDone'),
  );
  const settings = useQuery({
    queryKey: ['admin', 'stories', 'settings'],
    queryFn: getStorySettings,
  });
  return (
    <section aria-label={t('admin.khawater.stories.title')}>
      {settings.data ? <Duration settings={settings.data} /> : null}
      <div className="flex gap-2 overflow-x-auto border-t border-line ps-4 pe-4 py-2.5">
        {(['reported', 'recent', 'pinned', 'hidden'] as const).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => {
              setFilter(f);
            }}
            className={cn(
              'h-8 shrink-0 rounded-pill px-3 text-xs font-bold',
              filter === f ? 'bg-brand text-white' : 'bg-chip',
            )}
          >
            {t(`admin.khawater.stories.filters.${f}`)}
          </button>
        ))}
      </div>
      {filter === 'pinned' && settings.data ? (
        <p className="ps-4 pe-4 pb-2 text-xs text-sub">
          {t('admin.khawater.stories.pinHint', {
            max: settings.data.max_pinned,
            n: settings.data.pinned,
          })}
        </p>
      ) : null}
      {!q.data ? (
        <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>
      ) : q.data.length === 0 ? (
        <p className="py-6 text-center text-sm text-sub">{t('admin.khawater.none')}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 ps-4 pe-4 pb-4 sm:grid-cols-3">
          {q.data.map((s) => (
            <li key={s.id} className="flex flex-col gap-1.5">
              <a
                href={s.url}
                target="_blank"
                rel="noreferrer"
                className="relative block aspect-[9/16] overflow-hidden rounded-2xl bg-[radial-gradient(circle_at_50%_40%,var(--color-photo-a),var(--color-photo-b)_75%)]"
              >
                {s.type === 'image' || s.poster ? (
                  <img
                    src={s.type === 'image' ? s.url : s.poster}
                    alt={t('khawater.stories.of', { name: s.author })}
                    loading="lazy"
                    className="size-full object-cover"
                  />
                ) : (
                  <video
                    src={`${s.url}#t=0.1`}
                    muted
                    playsInline
                    preload="metadata"
                    aria-label={t('khawater.stories.of', { name: s.author })}
                    className="size-full object-cover"
                  />
                )}
                {s.caption ? (
                  <span className="absolute inset-x-0 bottom-0 bg-black/60 p-1.5 text-xs font-bold text-white">
                    {s.caption}
                  </span>
                ) : null}
              </a>
              <p className="text-xs text-sub">
                <b className="text-ink">{s.author}</b> · <bdi dir="ltr">{s.phone}</bdi>
                <br />
                {relativeTime(s.created_at)} ·{' '}
                {t('admin.khawater.stories.views', { n: formatCount(s.views) })}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {s.reports > 0 ? (
                  <span className="rounded-chip bg-live-soft px-2 py-0.5 font-bold text-danger">
                    {t('admin.khawater.reports', { n: formatCount(s.reports) })}
                  </span>
                ) : null}
                {s.hidden ? (
                  <span className="rounded-chip bg-primary px-2 py-0.5 font-bold text-on-primary">
                    {t('admin.khawater.hidden')}
                  </span>
                ) : null}
                {s.pinned ? (
                  <span className="rounded-chip bg-gold-soft px-2 py-0.5 font-bold text-gold-ink">
                    {t('admin.khawater.stories.pinnedBadge')}
                  </span>
                ) : null}
              </div>
              {s.pinned || !s.hidden ? (
                <Button
                  variant="secondary"
                  disabled={pin.isPending}
                  onClick={() => {
                    pin.mutate({ id: s.id, pin: !s.pinned });
                  }}
                >
                  {s.pinned ? t('admin.khawater.stories.unpin') : t('admin.khawater.stories.pin')}
                </Button>
              ) : null}
              <Button
                variant={s.hidden ? 'secondary' : 'danger'}
                disabled={hide.isPending}
                onClick={() => {
                  hide.mutate({ id: s.id, hide: !s.hidden });
                }}
              >
                {s.hidden ? t('admin.khawater.show') : t('admin.khawater.hide')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** How long a story stays: hours or days, 1 hour to 30 days. */
function Duration({ settings }: { settings: StorySettings }) {
  const { t } = useTranslation();
  const days = settings.hours % 24 === 0;
  const [unit, setUnit] = useState<'hours' | 'days'>(days ? 'days' : 'hours');
  const [amount, setAmount] = useState(String(days ? settings.hours / 24 : settings.hours));
  const save = useAdminMutation(
    (hours: number) => setStoryHours(hours),
    t('admin.khawater.stories.saved'),
  );
  const hours = Math.round(Number(amount) * (unit === 'days' ? 24 : 1));
  const valid = Number.isFinite(hours) && hours >= 1 && hours <= MAX_STORY_HOURS;
  const now =
    settings.hours % 24 === 0
      ? t('admin.khawater.stories.inDays', { n: settings.hours / 24 })
      : t('admin.khawater.stories.inHours', { n: settings.hours });
  return (
    <form
      className="flex flex-col gap-2 border-t border-line ps-4 pe-4 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) save.mutate(hours);
      }}
    >
      <h3 className="text-sm font-extrabold">
        ⏱️ {t('admin.khawater.stories.duration')} ·{' '}
        <span className="font-bold text-sub">
          {t('admin.khawater.stories.current', { text: now })}
        </span>
      </h3>
      <div className="flex items-center gap-2">
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={unit === 'days' ? 30 : MAX_STORY_HOURS}
          value={amount}
          aria-label={t('admin.khawater.stories.amount')}
          onChange={(e) => {
            setAmount(e.target.value);
          }}
          className="h-11 w-24 rounded-chip border border-line bg-surface px-3 text-center font-bold"
        />
        <select
          value={unit}
          aria-label={t('admin.khawater.stories.unit')}
          onChange={(e) => {
            setUnit(e.target.value === 'days' ? 'days' : 'hours');
          }}
          className="h-11 rounded-chip border border-line bg-surface px-3 font-bold"
        >
          <option value="hours">{t('admin.khawater.stories.hours')}</option>
          <option value="days">{t('admin.khawater.stories.days')}</option>
        </select>
        <Button type="submit" disabled={!valid || save.isPending}>
          {t('admin.khawater.stories.save')}
        </Button>
      </div>
      <p className={cn('text-xs', valid ? 'text-sub' : 'font-bold text-danger')}>
        {valid ? t('admin.khawater.stories.durationHint') : t('admin.khawater.stories.tooLong')}
      </p>
    </form>
  );
}
