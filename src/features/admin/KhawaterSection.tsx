import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  MAX_PINNED,
  adminHideComment,
  adminHidePost,
  adminPinPost,
  getAdminPosts,
} from '@/api/posts';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { bgCss } from '@/features/khawater/backgrounds';
import { relativeTime } from '@/features/notifications/relativeTime';
import { formatCount } from '@/lib/format';
import { GuardAdmin } from './GuardAdmin';
import { LimitsAdmin } from './LimitsAdmin';
import { LiveAdmin } from './LiveAdmin';
import { QuestionsAdmin } from './QuestionsAdmin';
import { SoundsAdmin } from './SoundsAdmin';
import { StoriesAdmin } from './StoriesAdmin';
import { useAdminMutation } from './useAdminMutation';

const POST_FILTERS = ['reported', 'recent', 'hidden', 'pinned'] as const;
const FILTERS = [
  ...POST_FILTERS,
  'guard',
  'limits',
  'stories',
  'sounds',
  'live',
  'questions',
] as const;
type Filter = (typeof FILTERS)[number];

/**
 * «الخواطر» in the admin: reported posts and comments, hide or bring back, and pin up to 3
 * public posts to the top of «الكل». Private posts never show.
 */
export function KhawaterSection() {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<Filter>('reported');
  const postFilter = POST_FILTERS.find((f) => f === filter);
  const q = useQuery({
    queryKey: ['admin', 'posts', filter],
    queryFn: () => getAdminPosts(postFilter ?? 'reported'),
    enabled: postFilter !== undefined,
  });
  const hidePost = useAdminMutation(
    ({ id, hide }: { id: string; hide: boolean }) => adminHidePost(id, hide),
    ({ hide }) => t(hide ? 'admin.khawater.hiddenDone' : 'admin.khawater.shownDone'),
  );
  const pinPost = useAdminMutation(
    ({ id, pin }: { id: string; pin: boolean }) => adminPinPost(id, pin),
    ({ pin }) => t(pin ? 'admin.khawater.pinnedDone' : 'admin.khawater.unpinnedDone'),
  );
  const hideComment = useAdminMutation(
    ({ id, hide }: { id: string; hide: boolean }) => adminHideComment(id, hide),
    ({ hide }) => t(hide ? 'admin.khawater.hiddenDone' : 'admin.khawater.shownDone'),
  );
  const d = q.data;

  return (
    <div>
      <div className="flex gap-2 overflow-x-auto ps-4 pe-4 py-3">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => {
              setFilter(f);
            }}
            className={cn(
              'h-9 shrink-0 rounded-pill px-3.5 text-sm font-bold',
              filter === f ? 'bg-primary text-on-primary' : 'bg-chip',
            )}
          >
            {t(`admin.khawater.filters.${f}`)}
          </button>
        ))}
      </div>
      {filter === 'questions' ? (
        <QuestionsAdmin />
      ) : filter === 'stories' ? (
        <StoriesAdmin />
      ) : filter === 'sounds' ? (
        <SoundsAdmin />
      ) : filter === 'guard' ? (
        <GuardAdmin />
      ) : filter === 'limits' ? (
        <LimitsAdmin />
      ) : filter === 'live' ? (
        <LiveAdmin />
      ) : !d ? (
        <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>
      ) : (
        <>
          <h3 className="border-y border-line bg-chip ps-4 pe-4 py-2 text-sm font-bold">
            {t('admin.khawater.posts')} ({formatCount(d.posts.length)})
          </h3>
          {filter === 'pinned' ? (
            <p className="ps-4 pe-4 pt-3 text-xs text-sub">
              {t('admin.khawater.pinHint', { max: MAX_PINNED })}
            </p>
          ) : null}
          {d.posts.length === 0 ? (
            <p className="py-6 text-center text-sm text-sub">{t('admin.khawater.none')}</p>
          ) : (
            <ul className="divide-y divide-line">
              {d.posts.map((p) => {
                const css = bgCss(p.bg);
                return (
                  <li key={p.id} className="flex flex-col gap-2 ps-4 pe-4 py-3">
                    <p className="text-xs text-sub">
                      <b className="text-ink">{p.author}</b> · <bdi dir="ltr">{p.phone}</bdi> ·{' '}
                      {relativeTime(p.created_at)} ·{' '}
                      {t(
                        `admin.khawater.visibility.${p.visibility}` as 'admin.khawater.visibility.public',
                        { defaultValue: p.visibility },
                      )}
                    </p>
                    {p.body ? (
                      <p
                        dir="auto"
                        className={cn(
                          'rounded-chip p-3 text-sm whitespace-pre-line',
                          css ? 'font-bold text-white' : 'bg-chip',
                        )}
                        style={css ? { background: css } : undefined}
                      >
                        {p.body}
                      </p>
                    ) : null}
                    {p.link ? (
                      <a
                        href={p.link}
                        target="_blank"
                        rel="noreferrer"
                        dir="ltr"
                        className="truncate text-sm font-bold text-air underline"
                      >
                        🔗 {p.link}
                      </a>
                    ) : null}
                    {p.image ? (
                      <a href={p.image} target="_blank" rel="noreferrer" className="self-start">
                        <img
                          src={p.image}
                          alt={t('khawater.photo.alt', { name: p.author })}
                          loading="lazy"
                          className="max-h-48 rounded-chip bg-chip object-contain"
                        />
                      </a>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {p.reports > 0 ? (
                        <span className="rounded-chip bg-live-soft px-2 py-0.5 font-bold text-danger">
                          {t('admin.khawater.reports', { n: formatCount(p.reports) })}
                        </span>
                      ) : null}
                      {p.reasons.map((r) => (
                        <span key={r} className="rounded-chip bg-chip px-2 py-0.5">
                          {t(`khawater.reasons.${r}` as 'khawater.reasons.other', {
                            defaultValue: r,
                          })}
                        </span>
                      ))}
                      {p.hidden ? (
                        <span className="rounded-chip bg-primary px-2 py-0.5 font-bold text-on-primary">
                          {t('admin.khawater.hidden')}
                        </span>
                      ) : null}
                      {p.pinned ? (
                        <span className="rounded-chip bg-gold-soft px-2 py-0.5 font-bold text-gold-ink">
                          {t('admin.khawater.pinnedBadge')}
                        </span>
                      ) : null}
                      <span className="flex-1" />
                      {p.pinned || (p.visibility === 'public' && !p.hidden) ? (
                        <Button
                          variant="secondary"
                          disabled={pinPost.isPending}
                          onClick={() => {
                            pinPost.mutate({ id: p.id, pin: !p.pinned });
                          }}
                        >
                          {p.pinned ? t('admin.khawater.unpin') : t('admin.khawater.pin')}
                        </Button>
                      ) : null}
                      <Button
                        variant={p.hidden ? 'secondary' : 'danger'}
                        disabled={hidePost.isPending}
                        onClick={() => {
                          hidePost.mutate({ id: p.id, hide: !p.hidden });
                        }}
                      >
                        {p.hidden ? t('admin.khawater.show') : t('admin.khawater.hide')}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {filter !== 'recent' ? (
            <>
              <h3 className="border-y border-line bg-chip ps-4 pe-4 py-2 text-sm font-bold">
                {t('admin.khawater.comments')} ({formatCount(d.comments.length)})
              </h3>
              {d.comments.length === 0 ? (
                <p className="py-6 text-center text-sm text-sub">{t('admin.khawater.none')}</p>
              ) : (
                <ul className="divide-y divide-line">
                  {d.comments.map((c) => (
                    <li key={c.id} className="flex items-start gap-3 ps-4 pe-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-sub">
                          <b className="text-ink">{c.author}</b> · <bdi dir="ltr">{c.phone}</bdi> ·{' '}
                          {relativeTime(c.created_at)}
                          {c.reports > 0
                            ? ` · ${t('admin.khawater.reports', { n: formatCount(c.reports) })}`
                            : ''}
                        </p>
                        <p dir="auto" className="mt-1 text-sm whitespace-pre-line">
                          {c.body}
                        </p>
                      </div>
                      <Button
                        variant={c.hidden ? 'secondary' : 'danger'}
                        disabled={hideComment.isPending}
                        onClick={() => {
                          hideComment.mutate({ id: c.id, hide: !c.hidden });
                        }}
                      >
                        {c.hidden ? t('admin.khawater.show') : t('admin.khawater.hide')}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
