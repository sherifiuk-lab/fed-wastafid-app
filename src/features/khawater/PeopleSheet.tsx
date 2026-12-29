import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ShareApp } from '@/api/pointsSources';
import { getPostPeople, type Post, type PostPerson } from '@/api/posts';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { relativeTime } from '@/features/notifications/relativeTime';
import { useErrorText } from '@/features/account/useErrorText';
import { FollowButton } from '@/features/follows/FollowButton';
import { MemberFace, MemberLink } from '@/features/follows/MemberFace';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { reactionOf, topKinds } from './reactions';

type Tab = string;

/** «التفاعلات»: all / each reaction / who shared it, with follow buttons. `kind` = the first tab. */
export function PeopleSheet({
  post,
  kind,
  onClose,
}: {
  post: Post;
  kind: 'reactions' | 'shares' | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab | null>(null);
  const current: Tab = tab ?? (kind === 'shares' ? 'shares' : 'all');
  return (
    <Sheet
      open={kind !== null}
      onOpenChange={(o) => {
        if (!o) {
          setTab(null);
          onClose();
        }
      }}
      title={t('khawater.stats.title')}
    >
      {kind !== null ? <People post={post} tab={current} setTab={setTab} /> : null}
    </Sheet>
  );
}

function People({ post, tab, setTab }: { post: Post; tab: Tab; setTab: (t: Tab) => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  const list = tab === 'shares' ? 'shares' : 'reactions';
  const q = useQuery({
    queryKey: ['posts', 'people', phone, post.id, list],
    queryFn: () => getPostPeople(phone, post.id, list),
    retry: false,
  });
  const kinds = topKinds(post.reaction_counts, 6);
  const tabs: { key: Tab; label: string }[] = [
    { key: 'all', label: t('khawater.stats.all', { n: formatCount(post.reactors_count) }) },
    ...kinds.map((k) => ({
      key: k,
      label: `${reactionOf(k)?.emoji ?? ''} ${formatCount(post.reaction_counts[k] ?? 0)}`,
    })),
    ...(post.shares > 0
      ? [{ key: 'shares', label: t('khawater.sharesCount', { n: formatCount(post.shares) }) }]
      : []),
  ];
  const people = (q.data ?? []).filter(
    (p) => tab === 'all' || tab === 'shares' || p.kinds.includes(tab),
  );
  return (
    <div className="-mx-4">
      <div
        role="tablist"
        className="flex gap-1 overflow-x-auto border-b border-line px-3 [scrollbar-width:none]"
      >
        {tabs.map((x) => (
          <button
            key={x.key}
            type="button"
            role="tab"
            aria-selected={tab === x.key}
            onClick={() => {
              setTab(x.key);
            }}
            className={cn(
              'h-11 shrink-0 border-b-[3px] px-3 text-[14.5px] font-bold whitespace-nowrap',
              tab === x.key ? 'border-like text-like' : 'border-transparent text-sub',
            )}
          >
            {x.label}
          </button>
        ))}
      </div>
      {q.isPending ? (
        <p className="py-6 text-center text-sm text-sub">{t('common.loading')}</p>
      ) : q.isError ? (
        <p className="py-6 text-center text-sm text-sub">{errorText(q.error)}</p>
      ) : people.length === 0 ? (
        <p className="py-6 text-center text-sm text-sub">{t('khawater.nobodyYet')}</p>
      ) : (
        <ul className="pb-2">
          {people.map((p) => {
            if (tab === 'shares') return <Sharer key={p.id} person={p} />;
            const r = reactionOf(p.kinds[0]);
            return (
              <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                <MemberLink id={p.id} className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="relative">
                    <MemberFace card={p} size={44} />
                    {r ? (
                      <span
                        aria-hidden
                        className="absolute -bottom-1 -start-1 grid size-5 place-items-center rounded-full bg-surface text-[13px]"
                      >
                        {r.emoji}
                      </span>
                    ) : null}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-bold">{p.name}</span>
                    {p.governorate ? (
                      <span className="block truncate text-xs text-sub">{p.governorate}</span>
                    ) : null}
                  </span>
                </MemberLink>
                {p.me ? null : <FollowButton member={p} small />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Who shared it, and how many times; a tap opens when and with which apps, and their page. */
function Sharer({ person: p }: { person: PostPerson }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const apps = Object.entries(p.apps ?? {}).sort((a, b) => b[1] - a[1]);
  return (
    <li className="px-4 py-2.5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            setOpen((v) => !v);
          }}
          className="flex min-w-0 flex-1 items-center gap-3 text-start"
        >
          <MemberFace card={p} size={44} />
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-bold">{p.name}</span>
            <span className="block truncate text-xs text-sub">
              {t('khawater.sharer.times', { n: formatCount(p.times) })}
              <span aria-hidden> {open ? '▴' : '▾'}</span>
            </span>
          </span>
        </button>
        {p.me ? null : <FollowButton member={p} small />}
      </div>
      {open ? (
        <div className="mt-2 flex flex-col gap-1.5 rounded-chip bg-chip px-3 py-2.5 text-[13.5px]">
          {p.last_at ? <p>{t('khawater.sharer.last', { when: relativeTime(p.last_at) })}</p> : null}
          {apps.map(([app, n]) => (
            <p key={app} className="flex justify-between gap-3">
              <span>{t(`khawater.sharer.apps.${app as ShareApp}`)}</span>
              <span className="font-bold tabular-nums">{formatCount(n)}</span>
            </p>
          ))}
          {p.me ? null : (
            <MemberLink id={p.id} className="font-bold text-like">
              {t('khawater.sharer.page')}
            </MemberLink>
          )}
        </div>
      ) : null}
    </li>
  );
}
