import { useTranslation } from 'react-i18next';
import { reactToComment, type PostComment, type ReactionKind } from '@/api/posts';
import { cn } from '@/components/ui/cn';
import { toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { MemberFace, MemberLink } from '@/features/follows/MemberFace';
import { relativeTime } from '@/features/notifications/relativeTime';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { ReactButton } from './ReactButton';
import { reactionOf } from './reactions';
import { useLongPress } from './useLongPress';

/** A change to one comment kept on screen until the server's copy arrives. */
export type Patch = Partial<PostComment> & { id: string; removed?: boolean };

/** One comment (or reply): reactions, edit, delete and report. */
export function Comment({
  c,
  reply,
  fresh,
  onReply,
  onMenu,
  onPatch,
}: {
  c: PostComment;
  reply?: boolean;
  /** Written since I last opened these comments: «جديد». */
  fresh?: boolean;
  /** `privately`: «رد خاص», seen only by the comment's writer and the post's writer. */
  onReply: (c: PostComment, privately?: boolean) => void;
  onMenu: (c: PostComment) => void;
  onPatch: (p: Patch) => void;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  const hold = useLongPress(
    () => undefined,
    () => {
      onMenu(c);
    },
  );
  const react = async (k: ReactionKind | null) => {
    const was = c.my_reaction;
    const likes = c.likes + (was ? 0 : 1) - (k ? 0 : 1);
    const kinds = k && !c.kinds.includes(k) ? [...c.kinds, k] : c.kinds;
    onPatch({ id: c.id, my_reaction: k, liked: k === 'like', likes, kinds: likes ? kinds : [] });
    try {
      await reactToComment(phone, c.id, k ?? (was as ReactionKind | null) ?? 'like', Boolean(k));
    } catch (e) {
      onPatch({ id: c.id, my_reaction: was, liked: c.liked, likes: c.likes, kinds: c.kinds });
      toastError(errorText(e));
    }
  };
  const top = c.kinds.slice(0, 2).map((k) => reactionOf(k));
  return (
    <div className={cn('flex items-start gap-2', reply && 'ms-11')}>
      <MemberLink id={c.author.id} label={c.author.name} className="shrink-0">
        <MemberFace card={c.author} size={reply ? 28 : 36} />
      </MemberLink>
      <div className="min-w-0 flex-1">
        <div
          {...hold}
          className="relative inline-block max-w-full rounded-[18px] bg-chip px-3 py-2 select-none [-webkit-touch-callout:none]"
        >
          <p className="flex items-center gap-1.5 text-[13.5px] font-bold">
            <MemberLink id={c.author.id}>{c.author.name}</MemberLink>
            {c.is_author ? (
              <span className="rounded-chip bg-read-soft px-1.5 text-[10.5px] font-bold text-read">
                {t('khawater.thread.author')}
              </span>
            ) : null}
            {fresh ? (
              <span className="rounded-chip bg-brand px-1.5 text-[10.5px] font-bold text-white">
                {t('khawater.thread.new')}
              </span>
            ) : null}
            {c.private ? (
              <span className="rounded-chip bg-gold-soft px-1.5 text-[10.5px] font-bold text-gold-ink">
                🔒 {t('khawater.thread.private')}
              </span>
            ) : null}
          </p>
          <p
            dir="auto"
            className="text-[15px] leading-relaxed break-words whitespace-pre-line select-text"
          >
            {c.body}
          </p>
          {c.likes > 0 ? (
            <span
              aria-hidden
              className="absolute -end-3 -bottom-2.5 flex items-center gap-0.5 rounded-pill bg-surface py-0.5 ps-0.5 pe-1.5 text-xs text-sub shadow-[0_1px_3px_rgb(0_0_0/0.2)]"
            >
              {top.map((r) =>
                r ? (
                  <span key={r.key} className="grid size-4 place-items-center text-[13px]">
                    {r.emoji}
                  </span>
                ) : null,
              )}
              {c.likes > 1 ? formatCount(c.likes) : null}
            </span>
          ) : null}
        </div>
        <p
          className={cn(
            'flex items-center gap-5 ps-3 text-[12.5px] font-bold text-sub',
            c.likes > 0 ? 'mt-4' : 'mt-1.5',
          )}
        >
          <time dateTime={c.created_at}>{relativeTime(c.created_at)}</time>
          <ReactButton
            variant="comment"
            current={c.my_reaction}
            name={c.author.name}
            onReact={(k) => void react(k)}
          />
          <button
            type="button"
            onClick={() => {
              onReply(c);
            }}
            className="relative after:absolute after:-inset-2"
          >
            {t('khawater.thread.reply')}
          </button>
          {c.mine ? null : (
            <button
              type="button"
              aria-label={t('khawater.thread.privateReplyTo', { name: c.author.name })}
              onClick={() => {
                onReply(c, true);
              }}
              className="relative whitespace-nowrap after:absolute after:-inset-2"
            >
              🔒 {t('khawater.thread.privateReply')}
            </button>
          )}
          {c.edited ? <span className="font-normal">{t('khawater.thread.edited')}</span> : null}
          <button
            type="button"
            onClick={() => {
              onMenu(c);
            }}
            className="relative ms-auto px-1 text-base leading-none after:absolute after:-inset-2"
            aria-label={t('khawater.thread.options', { name: c.author.name })}
          >
            <span aria-hidden>⋯</span>
          </button>
        </p>
      </div>
    </div>
  );
}
