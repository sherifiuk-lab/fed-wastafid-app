import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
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
import { reactionLine } from './reactionLine';
import { ReactionFaces } from './ReactionSummary';
import { usePostActions } from './usePostActions';

function Action({
  on,
  label,
  icon,
  tone,
  onClick,
  pressed,
}: {
  on: boolean;
  label: string;
  icon: string;
  tone: 'like' | 'love' | 'read' | 'plain';
  onClick: () => void;
  pressed?: boolean;
}) {
  const active = {
    like: 'bg-like-soft text-like',
    love: 'bg-love-soft text-love',
    read: 'bg-read-soft text-read',
    plain: '',
  }[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      {...(pressed === undefined ? {} : { 'aria-pressed': pressed })}
      className={cn(
        'flex h-10 items-center justify-center gap-1.5 rounded-chip text-[13px] font-extrabold transition-colors',
        on ? `${active} fw-press` : 'text-sub hover:bg-chip',
      )}
    >
      <span aria-hidden>{icon}</span>
      {label}
    </button>
  );
}

/** One «خاطرة» in a list: full width, colour card or text, the four buttons, the top comment. */
export function PostCard({ post, open = true }: { post: Post; open?: boolean }) {
  const { t } = useTranslation();
  const { react, read } = usePostActions(post);
  const [people, setPeople] = useState<'reactions' | 'reads' | null>(null);
  const a = post.author;
  const friends = a.following && a.follows_me;
  const mood = moodOf(post.mood);
  const line = reactionLine(post, t);
  const href = `/khawater/${post.id}`;

  return (
    <article
      aria-label={t('khawater.postBy', { name: a.name })}
      className="border-y border-line bg-surface"
    >
      <header className="flex items-center gap-3 ps-4 pe-2 pt-3">
        {post.mine ? (
          <MemberFace card={a} size={44} />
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
              <MemberFace card={a} size={friends ? 40 : 44} />
            </span>
          </Link>
        )}
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-1.5 text-[15px] font-extrabold">
            {post.mine ? (
              <span>
                {a.name}{' '}
                <span className="text-xs font-semibold text-sub">({t('khawater.you')})</span>
              </span>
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
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-sub">
            <Link to={href}>
              <time dateTime={post.created_at}>{relativeTime(post.created_at)}</time>
            </Link>
            <span aria-hidden>·</span>
            <span title={t(`khawater.visibility.${post.visibility}`)}>
              <span aria-hidden>{VIS_ICON[post.visibility]}</span>
              <span className="sr-only">{t(`khawater.visibility.${post.visibility}`)}</span>
              {post.visibility === 'private' ? ` ${t('khawater.visibility.private')}` : ''}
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

      {open ? (
        <Link to={href} className="block">
          <PostBody post={post} inLink />
        </Link>
      ) : (
        <PostBody post={post} full />
      )}

      <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-2 text-xs text-sub">
        <button
          type="button"
          disabled={!line}
          onClick={() => {
            setPeople('reactions');
          }}
          className="flex min-w-0 items-center gap-1.5"
        >
          <ReactionFaces post={post} />
          {line ? <span className="truncate">{line}</span> : null}
        </button>
        <span className="flex shrink-0 items-center gap-2">
          {post.comments > 0 ? (
            <Link to={href}>
              {t('khawater.commentsCount', { count: post.comments, n: formatCount(post.comments) })}
            </Link>
          ) : null}
          {post.reads > 0 ? (
            post.mine ? (
              <button
                type="button"
                onClick={() => {
                  setPeople('reads');
                }}
              >
                👁️ {formatCount(post.reads)}
              </button>
            ) : (
              <span>👁️ {formatCount(post.reads)}</span>
            )
          ) : null}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-1 border-t border-line px-2 py-1.5">
        <Action
          on={post.liked}
          pressed={post.liked}
          tone="like"
          icon="👍"
          label={t('khawater.like')}
          onClick={() => {
            react('like');
          }}
        />
        <Action
          on={post.loved}
          pressed={post.loved}
          tone="love"
          icon="❤️"
          label={t('khawater.love')}
          onClick={() => {
            react('love');
          }}
        />
        {open ? (
          <Link
            to={`${href}#comment`}
            className="flex h-10 items-center justify-center gap-1.5 rounded-chip text-[13px] font-extrabold text-sub hover:bg-chip"
          >
            <span aria-hidden>💬</span>
            {t('khawater.comment')}
          </Link>
        ) : (
          <Action
            on={false}
            tone="plain"
            icon="💬"
            label={t('khawater.comment')}
            onClick={() => {
              document.getElementById('comment-box')?.focus();
            }}
          />
        )}
        {post.mine ? (
          <Action
            on={false}
            tone="plain"
            icon="👁️"
            label={t('khawater.readsShort', { n: formatCount(post.reads) })}
            onClick={() => {
              setPeople('reads');
            }}
          />
        ) : (
          <Action
            on={post.read}
            pressed={post.read}
            tone="read"
            icon={post.read ? '✓' : '👁️'}
            label={t('khawater.read')}
            onClick={read}
          />
        )}
      </div>

      {open && post.top_comment ? (
        <Link to={href} className="flex items-start gap-2 px-4 pb-3">
          <MemberFace
            card={{
              id: post.top_comment.author_id,
              name: post.top_comment.author,
              avatar: post.top_comment.avatar,
            }}
            size={30}
          />
          <span className="min-w-0">
            <span className="block rounded-[16px] bg-chip px-3 py-1.5 text-[13.5px]">
              <b className="block text-[12.5px]">{post.top_comment.author}</b>
              <span className="line-clamp-2 break-words">{post.top_comment.body}</span>
            </span>
            {post.comments > 1 ? (
              <span className="mt-1 block ps-2 text-xs font-bold text-sub">
                {t('khawater.seeComments', { n: formatCount(post.comments) })}
              </span>
            ) : null}
          </span>
        </Link>
      ) : null}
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
