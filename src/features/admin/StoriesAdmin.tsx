import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adminHideStory, getAdminStories, type AdminStoriesFilter } from '@/api/stories';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { relativeTime } from '@/features/notifications/relativeTime';
import { formatCount } from '@/lib/format';
import { useAdminMutation } from './useAdminMutation';

/** «الحالات» in the admin: reported, the last two days, hidden; hide or bring back. */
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
  return (
    <section aria-label={t('admin.khawater.stories.title')}>
      <div className="flex gap-2 border-t border-line ps-4 pe-4 py-2.5">
        {(['reported', 'recent', 'hidden'] as const).map((f) => (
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
                className="relative block aspect-[9/16] overflow-hidden rounded-2xl bg-[#1d2733]"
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
                  <span className="rounded-chip bg-ink px-2 py-0.5 font-bold text-on-ink">
                    {t('admin.khawater.hidden')}
                  </span>
                ) : null}
              </div>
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
