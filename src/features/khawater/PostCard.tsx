import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Post } from '@/api/posts';
import { cn } from '@/components/ui/cn';
import { FollowButton } from '@/features/follows/FollowButton';
import { MemberFace } from '@/features/follows/MemberFace';
import { relativeTime } from '@/features/notifications/relativeTime';
import { formatCompact } from '@/lib/format';
import { useSession } from '@/state/session';
import { bgCss } from './backgrounds';
import { CommentsPanel } from './CommentsPanel';
import { moodOf } from './moods';
import { VIS_ICON } from './options';
import { PeopleSheet } from './PeopleSheet';
import { PinIcon } from './PinIcon';
import { LinkVideo } from './LinkVideo';
import { LiveNumbers } from './LiveNumbers';
import { PostBody } from './PostBody';
import { GoesSoon } from './GoesSoon';
import { PostMenu } from './PostMenu';
import { PostPhoto } from './PostPhoto';
import { PostReel } from './PostReel';
import { ReactButton } from './ReactButton';
import { reactionLine } from './reactionLine';
import { ReactionFaces } from './ReactionSummary';
import { useSharePost } from './share';
import { usePostActions } from './usePostActions';
import { useCountViews } from './views';

/**
 * One «خاطرة», laid out like a post on the big social apps: stats line, then three buttons,
 * and its comments open right under it. `inThread`: the post's own page, comments always open.
 */
export function PostCard({
  post,
  inThread = false,
  pinned = false,
}: {
  post: Post;
  inThread?: boolean;
  /** Pinned by the admin to the top of «الكل». */
  pinned?: boolean;
}) {
  const { t } = useTranslation();
  const { react } = usePostActions(post);
  const share = useSharePost();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const box = useRef<HTMLElement>(null);
  useCountViews(box, post.id, phone, queryClient, post.mine);
  // Only posts every member may see can be shared.
  const shareable = post.visibility === 'public';
  const [people, setPeople] = useState<'reactions' | 'shares' | null>(null);
  const a = post.author;
  const friends = a.following && a.follows_me;
  const mood = moodOf(post.mood);
  const line = reactionLine(post, t);
  const card = Boolean(post.body && bgCss(post.bg));
  const media = Boolean(post.reel ?? post.image);
  /** The pin sits on the colour card or the picture; words alone have it next to «⋮». */
  const pinOn = !pinned ? null : card ? 'card' : media ? 'media' : 'header';
  const href = `/khawater/${post.id}`;
  const [comments, setComments] = useState(inThread);
  const [focus, setFocus] = useState(0);
  /** «تعليق»: open the comments under the post and put the cursor in the box. */
  const writeComment = () => {
    setComments(true);
    setFocus((n) => n + 1);
  };
  /** «٣ تعليقات»: show or fold them. */
  const toggleComments = () => {
    if (!inThread) setComments((v) => !v);
  };

  return (
    <article
      ref={box}
      data-post={post.id}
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
          <p className="flex flex-wrap items-center gap-x-1.5 fs-15 font-bold">
            {post.mine ? (
              <span>{a.name}</span>
            ) : (
              <Link to={`/u/${a.id}`} className="min-w-0 [overflow-wrap:anywhere]">
                {a.name}
              </Link>
            )}
            {friends ? (
              <span className="rounded-chip bg-read-soft px-1.5 fs-11 font-bold text-read">
                {t('follows.friends')}
              </span>
            ) : null}
            {a.advertiser ? (
              <span className="rounded-chip bg-gold-soft px-1.5 fs-11 font-bold text-gold-ink">
                {t('khawater.advertiser')}
              </span>
            ) : null}
          </p>
          <p className="flex flex-wrap items-center gap-x-1.5 fs-12.5 text-sub">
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
        {pinOn === 'header' ? (
          <span role="img" aria-label={t('khawater.pinned')} className="text-gold-ink">
            <PinIcon on size={18} />
          </span>
        ) : null}
        <PostMenu post={post} />
      </header>

      <GoesSoon post={post} />

      {post.question ? (
        <p className="mx-4 mt-2 rounded-chip bg-gold-soft px-3 py-1.5 text-xs font-bold text-gold-ink">
          💡 {post.question}
        </p>
      ) : null}

      {post.body ? (
        <div className="relative">
          <PostBody post={post} full={inThread} />
          {pinOn === 'card' ? <PinBadge /> : null}
        </div>
      ) : null}
      {media ? (
        <div className="relative">
          {post.reel?.type === 'video' ? (
            <PostReel post={post} reel={post.reel} />
          ) : post.reel ? (
            <PostPhoto post={post} src={post.reel.url} />
          ) : (
            <PostPhoto post={post} />
          )}
          {pinOn === 'media' ? <PinBadge /> : null}
        </div>
      ) : null}

      {post.link ? (
        <div className="mt-3">
          <LinkVideo link={post.link} />
        </div>
      ) : null}

      {post.live ? <LiveNumbers post={post.id} live={post.live} /> : null}

      {line || post.comments > 0 || post.shares > 0 || post.views > 0 ? (
        <div className="flex items-center justify-between gap-3 px-4 pt-2.5 pb-2 fs-14 text-sub">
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
              <button
                type="button"
                onClick={toggleComments}
                aria-expanded={comments}
                className="hover:underline"
              >
                {t('khawater.commentsShort', { n: formatCompact(post.comments) })}
              </button>
            ) : null}
            {post.comments > 0 && post.shares > 0 ? <span aria-hidden>·</span> : null}
            {post.shares > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setPeople('shares');
                }}
                className="hover:underline"
              >
                {t('khawater.sharesCount', { n: formatCompact(post.shares) })}
              </button>
            ) : null}
            {(post.comments > 0 || post.shares > 0) && post.views > 0 ? (
              <span aria-hidden>·</span>
            ) : null}
            {post.views > 0 ? (
              <span>{t('khawater.viewsCount', { n: formatCompact(post.views) })}</span>
            ) : null}
          </span>
        </div>
      ) : null}

      <div
        className={cn(
          'mx-3 grid gap-1 border-t border-line py-1',
          shareable ? 'grid-cols-3' : 'grid-cols-2',
        )}
      >
        <ReactButton current={post.my_reaction} onReact={react} />
        <button
          type="button"
          onClick={writeComment}
          className="flex h-10 items-center justify-center gap-1.5 rounded-chip fs-14.5 font-bold text-sub hover:bg-chip"
        >
          <span aria-hidden>💬</span>
          {t('khawater.comment')}
        </button>
        {shareable ? (
          <button
            type="button"
            onClick={() => void share(post)}
            className="flex h-10 items-center justify-center gap-1.5 rounded-chip fs-14.5 font-bold whitespace-nowrap text-sub hover:bg-chip"
          >
            <ShareIcon />
            {t('khawater.shareButton')}
          </button>
        ) : null}
      </div>
      {comments ? <CommentsPanel postId={post.id} full={inThread} focus={focus} /> : null}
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

/** «مثبّتة»: a small white pin in the picture's far top corner, readable on any picture. */
function PinBadge() {
  const { t } = useTranslation();
  return (
    <span
      role="img"
      aria-label={t('khawater.pinned')}
      className="pointer-events-none absolute end-3 top-6 z-10 grid size-8 place-items-center rounded-full bg-black/45 text-white"
    >
      <PinIcon on size={18} />
    </span>
  );
}

/** A curved arrow like the big social apps' «مشاركة», pointing the way the text reads. */
function ShareIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width="21"
      height="21"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
      className="shrink-0 ltr:-scale-x-100"
    >
      <path d="M10 5.5 3.5 12l6.5 6.5v-4.1c4.6 0 7.8 1.3 10.5 4.6-.8-5.4-4-9.9-10.5-10.9V5.5Z" />
    </svg>
  );
}
