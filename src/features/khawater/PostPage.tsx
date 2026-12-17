import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams } from 'react-router';
import {
  addComment,
  deleteComment,
  reactToComment,
  reportPost,
  updateComment,
  type PostComment,
  type PostDetail,
} from '@/api/posts';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { MemberFace } from '@/features/follows/MemberFace';
import { useKhawaterPoints } from '@/features/points/sources';
import { myKhawaterAward } from '@/api/pointsSources';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { PeopleSheet } from './PeopleSheet';
import { PostCard } from './PostCard';
import { postKeys, usePostDetail } from './queries';
import { reactionLine } from './reactionLine';
import { REACTIONS } from './reactions';
import { ReactionFaces } from './ReactionSummary';
import { useViewport } from './useViewport';
import { Comment, type Patch } from './PostComment';

const QUICK = ['❤️', '😂', '🙏', '🌸', '👏', '🔥', '🤍', '😍'];

export function PostPage() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const khawaterPoints = useKhawaterPoints();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { id = '' } = useParams();
  const account = useSession((s) => s.account);
  const openAuth = useSession((s) => s.openAuth);
  const phone = account?.phone ?? '';
  const q = usePostDetail(id);
  const vp = useViewport();
  const fromFeed = Boolean((location.state as { sheet?: boolean } | null)?.sheet);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<PostComment | null>(null);
  const [privately, setPrivately] = useState(false);
  const [editing, setEditing] = useState<PostComment | null>(null);
  const [menu, setMenu] = useState<PostComment | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [emoji, setEmoji] = useState(false);
  const [stats, setStats] = useState(false);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<number | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  // A full-screen panel: the page behind it does not scroll.
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = before;
    };
  }, []);
  useEffect(() => {
    if (location.hash === '#comment') requestAnimationFrame(() => box.current?.focus());
  }, [location.hash]);
  // Grow with the text, up to five lines.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${String(Math.min(el.scrollHeight, 120))}px`;
  }, [text]);

  const close = () => {
    if (fromFeed) void navigate(-1);
    else void navigate('/khawater', { replace: true });
  };
  const key = postKeys.detail(phone, id);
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
        : await addComment(phone, id, body, replyTo?.id, privately);
      queryClient.setQueryData(key, fresh);
      // A comment on someone else's post pays once per post.
      if (!editing && !fresh.mine)
        void myKhawaterAward(phone, 'comment', id)
          .then((a) => {
            khawaterPoints('comment', a);
          })
          .catch(() => undefined);
      void queryClient.invalidateQueries({ queryKey: ['posts', 'feed'] });
      if (editing) toast(t('khawater.thread.saved'));
      if (replyTo) setOpen((s) => new Set(s).add(replyTo.parent_id ?? replyTo.id));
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
  const act = async (
    what: 'reply' | 'private' | 'copy' | 'edit' | 'delete' | 'report',
    c: PostComment,
  ) => {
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

  if (!account)
    return (
      <section className="flex flex-col items-center gap-3 ps-4 pe-4 py-10 text-center">
        <h2 className="text-lg font-bold">{t('khawater.signInToSee')}</h2>
        <Button variant="primary" onClick={() => openAuth()}>
          {t('app.signIn')}
        </Button>
      </section>
    );
  const p = q.data;
  const line = p ? reactionLine(p, t) : null;
  const top = p ? p.thread.filter((c) => !c.parent_id) : [];
  const replies = (cid: string) => (p ? p.thread.filter((c) => c.parent_id === cid) : []);
  const onReply = (c: PostComment, priv = false) => {
    void act(priv ? 'private' : 'reply', c);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('khawater.thread.title')}
      className="fw-sheet-in fixed inset-x-0 z-40 mx-auto flex max-w-2xl flex-col bg-surface"
      style={{
        top: vp.top + drag,
        height: vp.height,
        transition: dragging ? 'none' : 'top 200ms',
      }}
    >
      <div
        className="shrink-0 touch-none border-b border-line pt-[env(safe-area-inset-top)]"
        onPointerDown={(e) => {
          start.current = e.clientY;
          setDragging(true);
        }}
        onPointerMove={(e) => {
          if (start.current !== null) setDrag(Math.max(0, e.clientY - start.current));
        }}
        onPointerUp={() => {
          start.current = null;
          setDragging(false);
          if (drag > 110) close();
          else setDrag(0);
        }}
        onPointerCancel={() => {
          start.current = null;
          setDragging(false);
          setDrag(0);
        }}
      >
        <div aria-hidden className="mx-auto mt-2 h-1 w-10 rounded-pill bg-line" />
        <div className="flex items-center gap-2 px-2 py-1.5">
          <button
            type="button"
            onClick={close}
            aria-label={t('khawater.thread.close')}
            className="grid size-10 shrink-0 place-items-center rounded-full text-2xl hover:bg-chip"
          >
            <span aria-hidden>›</span>
          </button>
          {p && line ? (
            <button
              type="button"
              onClick={() => {
                setStats(true);
              }}
              className="flex min-w-0 items-center gap-1.5 text-[15px] font-bold"
            >
              <ReactionFaces counts={p.reaction_counts} />
              <span className="truncate">{line}</span>
              <span aria-hidden className="text-sub">
                ‹
              </span>
            </button>
          ) : (
            <h2 className="text-[17px] font-bold">{t('khawater.thread.title')}</h2>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {q.isPending ? (
          <p className="py-10 text-center text-sm text-sub">{t('common.loading')}</p>
        ) : !p ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <p className="text-sm text-sub">{errorText(q.error)}</p>
            <Button onClick={close}>{t('khawater.thread.back')}</Button>
          </div>
        ) : (
          <>
            {fromFeed ? null : <PostCard post={p} inThread />}
            <section className="px-3 py-3">
              {top.length === 0 ? (
                <p className="py-8 text-center text-sm text-sub">{t('khawater.thread.empty')}</p>
              ) : (
                <ul className="flex flex-col gap-5">
                  {top.map((c) => {
                    const rs = replies(c.id);
                    const shown = open.has(c.id) ? rs : rs.slice(0, 1);
                    return (
                      <li key={c.id} className="flex flex-col gap-4">
                        <Comment c={c} onReply={onReply} onMenu={setMenu} onPatch={patch} />
                        {shown.map((r) => (
                          <Comment
                            key={r.id}
                            c={r}
                            reply
                            onReply={onReply}
                            onMenu={setMenu}
                            onPatch={patch}
                          />
                        ))}
                        {rs.length > shown.length ? (
                          <button
                            type="button"
                            onClick={() => {
                              setOpen((s) => new Set(s).add(c.id));
                            }}
                            className="ms-11 self-start text-[13.5px] font-bold text-sub"
                          >
                            ↩︎{' '}
                            {t('khawater.thread.moreReplies', {
                              n: formatCount(rs.length - shown.length),
                            })}
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}
      </div>

      <div className="shrink-0 border-t border-line bg-surface px-3 pt-2 pb-[max(10px,env(safe-area-inset-bottom))]">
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
            size={36}
          />
          <div className="flex min-h-11 flex-1 items-end gap-1 rounded-[22px] bg-chip ps-4 pe-1.5 py-1">
            <textarea
              id="comment-box"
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
                ] as ['reply' | 'private' | 'copy' | 'edit' | 'delete' | 'report', string, string][]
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
      {p ? (
        <PeopleSheet
          post={p}
          kind={stats ? 'reactions' : null}
          onClose={() => {
            setStats(false);
          }}
        />
      ) : null}
    </div>
  );
}
