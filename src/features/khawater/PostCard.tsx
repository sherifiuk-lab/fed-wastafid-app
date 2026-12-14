import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import type { Post } from '@/api/posts';
import { cn } from '@/components/ui/cn';
import { FollowButton } from '@/features/follows/FollowButton';
import { MemberFace } from '@/features/follows/MemberFace';
import { relativeTime } from '@/features/notifications/relativeTime';
import { formatCount } from '@/lib/format';
import { moodOf } from './moods';
import { VIS_ICON } from './options';
import { PeopleSheet } from './PeopleSheet';
import { PostBody } from './PostBody';
import { PostMenu } from './PostMenu';
import { PostPhoto } from './PostPhoto';
import { ReactButton } from './ReactButton';
import { reactionLine } from './reactionLine';
import { ReactionFaces } from './ReactionSummary';
import { useSharePost } from './share';
import { usePostActions } from './usePostActions';

/** One «خاطرة», laid out like a post on the big social apps: stats line, then three buttons. */
export function PostCard({ post, inThread = false }: { post: Post; inThread?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { react, read } = usePostActions(post);
  const share = useSharePost();
  // Only posts every member may see can be shared.
  const shareable = post.visibility === 'public';
  const [people, setPeople] = useState<'reactions' | 'reads' | null>(null);
  const a = post.author;
  const friends = a.following && a.follows_me;
  const mood = moodOf(post.mood);
  const line = reactionLine(post, t);
  const href = `/khawater/${post.id}`;
  const openComments = () => {
    if (inThread) document.getElementById('comment-box')?.focus();
    else void navigate(href, { state: { sheet: true } });
  };

  return (
    <article
      aria-label={t('khawater.postBy', { name: a.name })}
      className="border-y border-line bg-surface"
    >
      <header className="flex items-center gap-3 ps-4 pe-2 pt-3">
        {post.mine ? (
          <MemberFace card={a} size={42} />
        ) : (
          <Link
            to={`/u/${a.id}`}
            aria-label={a.name}
            className={cn(
              'shrink-0 rounded-full',
              friends &&
                'bg-[conic-gradient(from_200deg,var(--color-gold),#00a884,var(--color-gold))] p-[2px]',
            )}
          >
            <span className={cn('block rounded-full', friends && 'bg-surface p-[2px]')}>
              <MemberFace card={a} size={friends ? 38 : 42} />
            </span>
          </Link>
        )}
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-1.5 text-[15px] font-bold">
            {post.mine ? (
              <span>{a.name}</span>
            ) : (
              <Link to={`/u/${a.id}`} className="truncate">
                {a.name}
              </Link>
            )}
            {friends ? (
              <span className="rounded-chip bg-[#d9f3ea] px-1.5 text-[11px] font-bold text-[#005c4b]">
                {t('follows.friends')}
              </span>
            ) : null}
            {a.advertiser ? (
              <span className="rounded-chip bg-gold-soft px-1.5 text-[11px] font-bold text-gold-ink">
                {t('khawater.advertiser')}
              </span>
            ) : null}
          </p>
          <p className="flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-sub">
            <Link to={href}>
              <time dateTime={post.created_at}>{relativeTime(post.created_at)}</time>
            </Link>
            <span aria-hidden>·</span>
            <span>
              <span aria-hidden>{VIS_ICON[post.visibility]}</span>
              <span className={post.visibility === 'private' ? '' : 'sr-only'}>
                {' '}
                {t(`khawater.visibility.${post.visibility}`)}
              </span>
            </span>
            {mood ? (
              <span className="rounded-pill bg-gold-soft px-2 font-bold text-gold-ink">
                {mood.emoji} {t(`khawater.moods.${mood.key}`)}
              </span>
            ) : null}
            {post.edited ? <span>· {t('khawater.edited')}</span> : null}
          </p>
        </div>
        {!post.mine && !a.following ? <FollowButton member={a} small /> : null}
        <PostMenu post={post} />
      </header>

      {post.question ? (
        <p className="mx-4 mt-2 rounded-chip bg-gold-soft px-3 py-1.5 text-xs font-bold text-gold-ink">
          💡 {post.question}
        </p>
      ) : null}

      {!post.body ? null : inThread ? (
        <PostBody post={post} full />
      ) : (
        <Link to={href} state={{ sheet: true }} className="block">
          <PostBody post={post} inLink />
        </Link>
      )}
      {post.image ? <PostPhoto post={post} /> : null}

      {line || post.comments > 0 || post.reads > 0 ? (
        <div className="flex items-center justify-between gap-3 px-4 pt-2.5 pb-2 text-[14px] text-sub">
          {line ? (
            <button
              type="button"
              onClick={() => {
                setPeople('reactions');
              }}
              className="flex min-w-0 items-center gap-1.5"
            >
              <ReactionFaces counts={post.reaction_counts} />
              <span className="truncate">{line}</span>
            </button>
          ) : (
            <span />
          )}
          <span className="flex shrink-0 items-center gap-1.5">
            {post.comments > 0 ? (
              <button type="button" onClick={openComments} className="hover:underline">
                {t('khawater.commentsShort', { n: formatCount(post.comments) })}
              </button>
            ) : null}
            {post.comments > 0 && post.reads > 0 ? <span aria-hidden>·</span> : null}
            {post.reads > 0 ? (
              post.mine ? (
                <button
                  type="button"
                  onClick={() => {
                    setPeople('reads');
                  }}
                  className="hover:underline"
                >
                  {t('khawater.readsCount', { n: formatCount(post.reads) })}
                </button>
              ) : (
                <span>{t('khawater.readsCount', { n: formatCount(post.reads) })}</span>
              )
            ) : null}
          </span>
        </div>
      ) : null}

      <div
        className={cn(
          'mx-3 grid gap-1 border-t border-line py-1',
          shareable ? 'grid-cols-4' : 'grid-cols-3',
        )}
      >
        <ReactButton current={post.my_reaction} onReact={react} />
        <button
          type="button"
          onClick={openComments}
          className="flex h-10 items-center justify-center gap-1.5 rounded-chip text-[14.5px] font-bold text-sub hover:bg-chip"
        >
          <span aria-hidden>💬</span>
          {t('khawater.comment')}
        </button>
        {post.mine ? (
          <button
            type="button"
            onClick={() => {
              setPeople('reads');
            }}
            className="flex h-10 items-center justify-center gap-1.5 rounded-chip text-[14.5px] font-bold text-sub hover:bg-chip"
          >
            <span aria-hidden>👁️</span>
            {t('khawater.readsShort', { n: formatCount(post.reads) })}
          </button>
        ) : (
          <button
            type="button"
            aria-pressed={post.read}
            onClick={read}
            className={cn(
              'flex h-10 items-center justify-center gap-1.5 rounded-chip text-[14.5px] font-bold',
              post.read ? 'fw-press text-read' : 'text-sub hover:bg-chip',
            )}
          >
            <span aria-hidden>{post.read ? '✓' : '👁️'}</span>
            {t('khawater.read')}
          </button>
        )}
        {shareable ? (
          <button
            type="button"
            onClick={() => void share(post)}
            className="flex h-10 items-center justify-center gap-1.5 rounded-chip text-[14.5px] font-bold whitespace-nowrap text-sub hover:bg-chip"
          >
            <span aria-hidden>↗️</span>
            {t('khawater.shareButton')}
          </button>
        ) : null}
      </div>
      <PeopleSheet
        post={post}
        kind={people}
        onClose={() => {
          setPeople(null);
        }}
      />
    </article>
  );
}
