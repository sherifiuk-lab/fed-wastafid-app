import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams } from 'react-router';
import {
  addComment,
  deleteComment,
  likeComment,
  reportPost,
  type PostComment,
  type PostDetail,
} from '@/api/posts';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { MemberFace, MemberLink } from '@/features/follows/MemberFace';
import { relativeTime } from '@/features/notifications/relativeTime';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { PostCard } from './PostCard';
import { postKeys, usePostDetail } from './queries';

const QUICK = ['❤️', '😂', '🙏', '🌸', '👏', '🔥', '🤍'];

function Comment({
  c,
  reply,
  onReply,
  onChanged,
}: {
  c: PostComment;
  reply?: boolean;
  onReply: (c: PostComment) => void;
  onChanged: (patch?: Partial<PostComment> & { id: string; removed?: boolean }) => void;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  const toggleLike = async () => {
    const on = !c.liked;
    onChanged({ id: c.id, liked: on, likes: c.likes + (on ? 1 : -1) });
    try {
      await likeComment(phone, c.id, on);
    } catch (e) {
      onChanged({ id: c.id, liked: c.liked, likes: c.likes });
      toastError(errorText(e));
    }
  };
  const remove = async () => {
    try {
      await deleteComment(phone, c.id);
      onChanged({ id: c.id, removed: true });
      toast(t('khawater.thread.commentDeleted'));
    } catch (e) {
      toastError(errorText(e));
    }
  };
  const report = async () => {
    try {
      await reportPost(phone, { comment: c.id }, 'comment');
      toast(t('khawater.reported'));
    } catch (e) {
      toastError(errorText(e));
    }
  };
  return (
    <li className={cn('flex items-start gap-2', reply && 'ms-10')}>
      <MemberLink id={c.author.id} label={c.author.name} className="shrink-0">
        <MemberFace card={c.author} size={reply ? 28 : 34} />
      </MemberLink>
      <div className="min-w-0 flex-1">
        <div className="inline-block max-w-full rounded-[18px] bg-chip px-3 py-2">
          <p className="flex items-center gap-1.5 text-[12.5px] font-extrabold">
            <MemberLink id={c.author.id}>{c.author.name}</MemberLink>
            {c.is_author ? (
              <span className="rounded-chip bg-[#d9f3ea] px-1.5 text-[10.5px] font-bold text-[#005c4b]">
                {t('khawater.thread.author')}
              </span>
            ) : null}
          </p>
          <p dir="auto" className="text-[14.5px] leading-relaxed break-words whitespace-pre-line">
            {c.body}
          </p>
        </div>
        <p className="mt-0.5 flex items-center gap-3 ps-2 text-xs font-bold text-sub">
          <time dateTime={c.created_at}>{relativeTime(c.created_at)}</time>
          <button
            type="button"
            aria-pressed={c.liked}
            aria-label={t('khawater.thread.likeComment', { name: c.author.name })}
            onClick={() => void toggleLike()}
            className={cn('relative after:absolute after:-inset-2', c.liked && 'text-love')}
          >
            ❤️ {c.likes > 0 ? formatCount(c.likes) : ''}
          </button>
          <button
            type="button"
            onClick={() => {
              onReply(c);
            }}
            className="relative after:absolute after:-inset-2"
          >
            {t('khawater.thread.reply')}
          </button>
          {c.can_delete ? (
            <button
              type="button"
              onClick={() => void remove()}
              className="relative text-danger after:absolute after:-inset-2"
            >
              {t('khawater.thread.deleteComment')}
            </button>
          ) : null}
          {!c.mine ? (
            <button
              type="button"
              onClick={() => void report()}
              className="relative after:absolute after:-inset-2"
            >
              {t('khawater.thread.reportComment')}
            </button>
          ) : null}
        </p>
      </div>
    </li>
  );
}

/** One «خاطرة» with its comments (one level of replies) and a comment box at the bottom. */
export function PostPage() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { id = '' } = useParams();
  const phone = useSession((s) => s.account?.phone ?? '');
  const account = useSession((s) => s.account);
  const q = usePostDetail(id);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<PostComment | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    if (location.hash === '#comment') requestAnimationFrame(() => box.current?.focus());
  }, [id, location.hash]);

  const p = q.data;
  const key = postKeys.detail(phone, id);
  const patch = (fn: (d: PostDetail) => PostDetail) => {
    queryClient.setQueryData<PostDetail>(key, (old) => (old ? fn(old) : old));
  };

  if (!account) return null;
  if (q.isPending)
    return <p className="py-10 text-center text-sm text-sub">{t('common.loading')}</p>;
  if (!p)
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        <p className="text-sm text-sub">{errorText(q.error)}</p>
        <Button
          onClick={() => {
            void navigate('/khawater');
          }}
        >
          {t('khawater.thread.back')}
        </Button>
      </div>
    );

  const top = p.thread.filter((c) => !c.parent_id);
  const replies = (cid: string) => p.thread.filter((c) => c.parent_id === cid);
  const onChanged = (x?: Partial<PostComment> & { id: string; removed?: boolean }) => {
    if (!x) return;
    patch((d) => ({
      ...d,
      comments: x.removed
        ? d.comments - 1 - d.thread.filter((c) => c.parent_id === x.id).length
        : d.comments,
      thread: x.removed
        ? d.thread.filter((c) => c.id !== x.id && c.parent_id !== x.id)
        : d.thread.map((c) => (c.id === x.id ? { ...c, ...x } : c)),
    }));
    if (x.removed) void queryClient.invalidateQueries({ queryKey: ['posts', 'feed'] });
  };
  const send = async (body = text) => {
    if (!body.trim()) return;
    setBusy(true);
    try {
      const fresh = await addComment(phone, id, body, replyTo?.id);
      queryClient.setQueryData(key, fresh);
      void queryClient.invalidateQueries({ queryKey: ['posts', 'feed'] });
      setText('');
      setReplyTo(null);
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh bg-canvas pb-44">
      <div className="flex items-center gap-2 border-b border-line bg-surface px-2 py-2">
        <button
          type="button"
          onClick={() => {
            if (window.history.length > 1) void navigate(-1);
            else void navigate('/khawater');
          }}
          className="flex h-10 items-center gap-1 rounded-pill px-3 text-sm font-bold hover:bg-chip"
        >
          <span aria-hidden className="text-lg">
            ›
          </span>
          {t('khawater.thread.back')}
        </button>
      </div>
      <PostCard post={p} open={false} />

      <section
        aria-label={t('khawater.thread.comments', { n: formatCount(p.comments) })}
        className="mt-2 border-y border-line bg-surface px-4 py-3"
      >
        <h3 className="mb-3 text-sm font-extrabold">
          {t('khawater.thread.comments', { n: formatCount(p.comments) })}
        </h3>
        {top.length === 0 ? (
          <p className="py-4 text-center text-sm text-sub">{t('khawater.thread.empty')}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {top.map((c) => (
              <li key={c.id}>
                <ul className="flex flex-col gap-2.5">
                  <Comment
                    c={c}
                    onReply={(x) => {
                      setReplyTo(x);
                      box.current?.focus();
                    }}
                    onChanged={onChanged}
                  />
                  {replies(c.id).map((r) => (
                    <Comment
                      key={r.id}
                      c={r}
                      reply
                      onReply={(x) => {
                        setReplyTo(x);
                        box.current?.focus();
                      }}
                      onChanged={onChanged}
                    />
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-2xl border-t border-line bg-surface px-3 pt-2 pb-[calc(env(safe-area-inset-bottom)+10px)]">
        {replyTo ? (
          <p className="mb-1.5 flex items-center justify-between gap-2 rounded-chip bg-chip px-3 py-1.5 text-xs font-bold">
            {t('khawater.thread.replyingTo', { name: replyTo.author.name })}
            <button
              type="button"
              onClick={() => {
                setReplyTo(null);
              }}
              className="text-sub"
            >
              {t('khawater.thread.cancelReply')}
            </button>
          </p>
        ) : null}
        <div
          role="group"
          aria-label={t('khawater.thread.quick')}
          className="mb-1.5 flex justify-between"
        >
          {QUICK.map((e) => (
            <button
              key={e}
              type="button"
              aria-label={e}
              disabled={busy}
              onClick={() => void send(e)}
              className="grid size-10 place-items-center rounded-chip text-[22px] hover:bg-chip"
            >
              {e}
            </button>
          ))}
        </div>
        <div className="flex items-end gap-2">
          <MemberFace
            card={{ id: account.phone, name: account.name, avatar: account.avatar }}
            size={34}
          />
          <textarea
            id="comment-box"
            ref={box}
            dir="auto"
            rows={1}
            maxLength={300}
            value={text}
            aria-label={t('khawater.thread.label')}
            placeholder={t('khawater.thread.placeholder')}
            onChange={(e) => {
              setText(e.target.value);
            }}
            className="max-h-28 min-h-10 flex-1 resize-none rounded-[20px] bg-chip px-4 py-2.5 text-[15px] outline-none"
          />
          <button
            type="button"
            aria-label={t('khawater.thread.send')}
            disabled={busy || !text.trim()}
            onClick={() => void send()}
            className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-white disabled:opacity-40"
          >
            <span aria-hidden className="-scale-x-100">
              ➤
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
