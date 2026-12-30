import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  addComment,
  deleteComment,
  reactToComment,
  reportPost,
  updateComment,
  type PostComment,
  type PostDetail,
} from '@/api/posts';
import { myKhawaterAward } from '@/api/pointsSources';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { MemberFace } from '@/features/follows/MemberFace';
import { useKhawaterPoints } from '@/features/points/sources';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { CommentOrderButton } from './CommentOrderButton';
import { orderComments, type CommentOrder } from './commentOrder';
import { Comment, type Patch } from './PostComment';
import { postKeys, usePostDetail } from './queries';
import { REACTIONS } from './reactions';
import { useCommentsSeen } from './useCommentsSeen';

const QUICK = ['❤️', '😂', '🙏', '🌸', '👏', '🔥', '🤍', '😍'];
/** Under a post in the feed: the first few comments, then «عرض تعليقات أكتر». */
const FIRST = 3;
const MORE = 10;

type Action = 'reply' | 'private' | 'copy' | 'edit' | 'delete' | 'report';

/**
 * The comments of one «خاطرة», opened right under it like the big social apps: the thread
 * (replies folded after the first), then the box to write in. `full`: the post's own page,
 * where every comment shows and the box stays at the bottom of the screen.
 */
export function CommentsPanel({
  postId,
  full = false,
  focus = 0,
}: {
  postId: string;
  full?: boolean;
  /** Bump it to put the cursor in the box («تعليق» pressed again). */
  focus?: number;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const khawaterPoints = useKhawaterPoints();
  const queryClient = useQueryClient();
  const account = useSession((s) => s.account);
  const phone = account?.phone ?? '';
  const q = usePostDetail(postId);
  const boxId = useId();
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<PostComment | null>(null);
  const [privately, setPrivately] = useState(false);
  const [editing, setEditing] = useState<PostComment | null>(null);
  const [menu, setMenu] = useState<PostComment | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [shown, setShown] = useState(FIRST);
  const [order, setOrder] = useState<CommentOrder>('newest');
  const [emoji, setEmoji] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const newest = q.data?.thread.reduce((m, c) => (c.created_at > m ? c.created_at : m), '') ?? '';
  const seen = useCommentsSeen(postId, newest || null);

  useEffect(() => {
    if (focus > 0) box.current?.focus({ preventScroll: false });
  }, [focus]);
  // Grow with the text, up to five lines.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${String(Math.min(el.scrollHeight, 120))}px`;
  }, [text]);

  if (!account) return null;

  const key = postKeys.detail(phone, postId);
  const patch = (x: Patch) => {
    queryClient.setQueryData<PostDetail>(key, (d) =>
      d
        ? {
            ...d,
            comments: x.removed
              ? d.comments - 1 - d.thread.filter((c) => c.parent_id === x.id).length
              : d.comments,
            thread: x.removed
              ? d.thread.filter((c) => c.id !== x.id && c.parent_id !== x.id)
              : d.thread.map((c) => (c.id === x.id ? { ...c, ...x } : c)),
          }
        : d,
    );
    if (x.removed) void queryClient.invalidateQueries({ queryKey: ['posts', 'feed'] });
  };
  const send = async (body = text) => {
    if (!body.trim()) return;
    setBusy(true);
    try {
      const fresh = editing
        ? await updateComment(phone, editing.id, body)
        : await addComment(phone, postId, body, replyTo?.id, privately);
      queryClient.setQueryData(key, fresh);
      // A comment on someone else's post pays once per post.
      if (!editing && !fresh.mine)
        void myKhawaterAward(phone, 'comment', postId)
          .then((a) => {
            khawaterPoints('comment', a);
          })
          .catch(() => undefined);
      void queryClient.invalidateQueries({ queryKey: ['posts', 'feed'] });
      if (editing) toast(t('khawater.thread.saved'));
      if (replyTo) setOpen((s) => new Set(s).add(replyTo.parent_id ?? replyTo.id));
      // A new comment of one's own shows: on top, newest first.
      else if (!editing) {
        setOrder('newest');
        head.current?.scrollIntoView({ block: 'nearest' });
      }
      setText('');
      setReplyTo(null);
      setPrivately(false);
      setEditing(null);
      setEmoji(false);
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const act = async (what: Action, c: PostComment) => {
    setMenu(null);
    if (what === 'reply' || what === 'private') {
      setEditing(null);
      setReplyTo(c);
      setPrivately(what === 'private');
      box.current?.focus();
    } else if (what === 'edit') {
      setReplyTo(null);
      setPrivately(false);
      setEditing(c);
      setText(c.body);
      box.current?.focus();
    } else if (what === 'copy') {
      try {
        await navigator.clipboard.writeText(c.body);
        toast(t('khawater.thread.copied'));
      } catch {
        /* clipboard blocked: nothing to do */
      }
    } else {
      try {
        if (what === 'delete') {
          await deleteComment(phone, c.id);
          patch({ id: c.id, removed: true });
          toast(t('khawater.thread.commentDeleted'));
        } else {
          await reportPost(phone, { comment: c.id }, 'comment');
          toast(t('khawater.reported'));
        }
      } catch (e) {
        toastError(errorText(e));
      }
    }
  };

  const p = q.data;
  const top = p ? orderComments(p.thread, order) : [];
  const visible = full || order === 'all' ? top : top.slice(0, shown);
  const replies = (cid: string) => (p ? p.thread.filter((c) => c.parent_id === cid) : []);
  const isNew = (c: PostComment) => seen !== null && !c.mine && c.created_at > seen;
  const onReply = (c: PostComment, priv = false) => {
    void act(priv ? 'private' : 'reply', c);
  };

  return (
    <section aria-label={t('khawater.thread.title')} className="border-t border-line">
      <div ref={head} className="scroll-mt-20 px-3 pt-3">
        {top.length > 1 ? <CommentOrderButton order={order} onOrder={setOrder} /> : null}
        {q.isPending ? (
          <p className="py-4 text-center text-sm text-sub">{t('common.loading')}</p>
        ) : !p ? (
          <p className="py-4 text-center text-sm text-sub">{errorText(q.error)}</p>
        ) : top.length === 0 ? (
          <p className="py-4 text-center text-sm text-sub">{t('khawater.thread.empty')}</p>
        ) : (
          <ul className="flex flex-col gap-4 pb-3">
            {visible.map((c) => {
              const rs = replies(c.id);
              const some = order === 'all' || open.has(c.id) ? rs : rs.slice(0, 1);
              return (
                <li key={c.id} className="flex flex-col gap-3">
                  <Comment
                    c={c}
                    fresh={isNew(c)}
                    onReply={onReply}
                    onMenu={setMenu}
                    onPatch={patch}
                  />
                  {some.map((r) => (
                    <Comment
                      key={r.id}
                      c={r}
                      reply
                      fresh={isNew(r)}
                      onReply={onReply}
                      onMenu={setMenu}
                      onPatch={patch}
                    />
                  ))}
                  {rs.length > some.length ? (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen((s) => new Set(s).add(c.id));
                      }}
                      className="ms-11 self-start text-[13.5px] font-bold text-sub"
                    >
                      ↩︎{' '}
                      {t('khawater.thread.moreReplies', {
                        n: formatCount(rs.length - some.length),
                      })}
                    </button>
                  ) : null}
                </li>
              );
            })}
            {top.length > visible.length ? (
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setShown((n) => n + MORE);
                  }}
                  className="text-[14px] font-bold text-sub hover:underline"
                >
                  {t('khawater.thread.more', { n: formatCount(top.length - visible.length) })}
                </button>
              </li>
            ) : null}
          </ul>
        )}
      </div>

      <div
        className={cn(
          'bg-surface px-3 pt-1 pb-3',
          full &&
            'sticky bottom-0 border-t border-line pt-2 pb-[max(10px,env(safe-area-inset-bottom))]',
        )}
      >
        {replyTo || editing ? (
          <p
            className={cn(
              'mb-2 flex items-center justify-between gap-2 rounded-chip px-3 py-1.5 text-[13px] font-bold',
              privately && !editing ? 'bg-gold-soft text-gold-ink' : 'bg-read-soft text-read',
            )}
          >
            <span className="min-w-0">
              {editing
                ? `✏️ ${t('khawater.thread.editing')}`
                : privately
                  ? `🔒 ${t('khawater.thread.privateReplyingTo', { name: replyTo?.author.name ?? '' })}`
                  : `↩︎ ${t('khawater.thread.replyingTo', { name: replyTo?.author.name ?? '' })}`}
            </span>
            <button
              type="button"
              onClick={() => {
                if (editing) setText('');
                setReplyTo(null);
                setPrivately(false);
                setEditing(null);
              }}
              aria-label={
                editing ? t('khawater.thread.cancelEdit') : t('khawater.thread.cancelReply')
              }
              className="relative px-1 after:absolute after:-inset-2"
            >
              ✕
            </button>
          </p>
        ) : null}
        {emoji ? (
          <div
            role="group"
            aria-label={t('khawater.thread.quick')}
            className="mb-1 flex justify-between"
          >
            {QUICK.map((e) => (
              <button
                key={e}
                type="button"
                aria-label={e}
                onClick={() => {
                  setText((v) => (v + e).slice(0, 300));
                  box.current?.focus();
                }}
                className="grid size-10 place-items-center rounded-chip text-[24px] hover:bg-chip"
              >
                {e}
              </button>
            ))}
          </div>
        ) : null}
        <div className="flex items-end gap-2">
          <MemberFace
            card={{ id: account.phone, name: account.name, avatar: account.avatar }}
            size={32}
          />
          <div className="flex min-h-10 flex-1 items-end gap-1 rounded-[20px] bg-chip ps-4 pe-1.5 py-0.5">
            <textarea
              id={boxId}
              ref={box}
              dir="auto"
              rows={1}
              maxLength={300}
              value={text}
              aria-label={t('khawater.thread.label')}
              placeholder={t('khawater.thread.as', { name: account.name.split(' ')[0] ?? '' })}
              onChange={(e) => {
                setText(e.target.value);
              }}
              className="max-h-[120px] min-h-9 flex-1 resize-none bg-transparent py-1.5 text-[16px] leading-6 outline-none placeholder:text-sub"
            />
            <button
              type="button"
              aria-label={t('khawater.thread.emoji')}
              aria-pressed={emoji}
              onClick={() => {
                setEmoji((v) => !v);
              }}
              className="grid size-9 shrink-0 place-items-center rounded-full text-xl"
            >
              😊
            </button>
            {text.trim() ? (
              <button
                type="button"
                aria-label={t('khawater.thread.send')}
                disabled={busy}
                onClick={() => void send()}
                className="fw-pop grid size-9 shrink-0 place-items-center rounded-full bg-brand text-white disabled:opacity-50"
              >
                <span aria-hidden className="-scale-x-100 text-sm">
                  ➤
                </span>
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <Sheet
        open={menu !== null}
        onOpenChange={(o) => {
          if (!o) setMenu(null);
        }}
        title={menu?.author.name ?? ''}
        description={menu ? `«${menu.body.slice(0, 80)}»` : undefined}
      >
        {menu ? (
          <div className="-mx-4 pb-2">
            <div
              role="toolbar"
              aria-label={t('khawater.reactions.pick')}
              className="flex justify-around border-b border-line px-3 pb-3"
            >
              {REACTIONS.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  aria-label={t(`khawater.reactions.${r.key}`)}
                  aria-pressed={menu.my_reaction === r.key}
                  onClick={() => {
                    const c = menu;
                    setMenu(null);
                    const was = c.my_reaction;
                    const k = was === r.key ? null : r.key;
                    patch({
                      id: c.id,
                      my_reaction: k,
                      likes: c.likes + (was ? 0 : 1) - (k ? 0 : 1),
                    });
                    void reactToComment(phone, c.id, k ?? r.key, Boolean(k)).catch((e: unknown) => {
                      toastError(errorText(e));
                    });
                  }}
                  className={cn(
                    'grid size-12 place-items-center rounded-full text-[30px]',
                    menu.my_reaction === r.key && 'bg-chip',
                  )}
                >
                  {r.emoji}
                </button>
              ))}
            </div>
            <ul>
              {(
                [
                  ['reply', '↩︎', t('khawater.thread.replyTo', { name: menu.author.name })],
                  ...(!menu.mine
                    ? [
                        [
                          'private',
                          '🔒',
                          t('khawater.thread.privateReplyTo', { name: menu.author.name }),
                        ],
                      ]
                    : []),
                  ['copy', '📋', t('khawater.thread.copy')],
                  ...(menu.mine ? [['edit', '✏️', t('khawater.thread.edit')]] : []),
                  ...(menu.can_delete ? [['delete', '🗑️', t('khawater.thread.delete')]] : []),
                  ...(!menu.mine ? [['report', '🚩', t('khawater.thread.report')]] : []),
                ] as [Action, string, string][]
              ).map(([k, icon, label]) => (
                <li key={k}>
                  <button
                    type="button"
                    onClick={() => void act(k, menu)}
                    className={cn(
                      'flex h-14 w-full items-center gap-4 px-5 text-[16px] font-semibold hover:bg-chip',
                      (k === 'report' || k === 'delete') && 'text-danger',
                    )}
                  >
                    <span
                      aria-hidden
                      className="grid size-9 place-items-center rounded-full bg-chip text-lg"
                    >
                      {icon}
                    </span>
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Sheet>
    </section>
  );
}
