import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { deletePost, reportPost, updatePost, type Post, type Visibility } from '@/api/posts';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { cn } from '@/components/ui/cn';
import { useErrorText } from '@/features/account/useErrorText';
import { useAdmin } from '@/state/admin';
import { useSession } from '@/state/session';
import { AdminPostTools } from './AdminPostTools';
import { useComposer } from './composerState';
import { REPORT_REASONS, VISIBILITIES } from './options';
import { patchPost, removePost } from './queries';

/** ⋯ on a post: mine → who sees it, edit, delete; someone else's → report. An admin gets their tools. */
export function PostMenu({
  post,
  onDeleted,
  tone = 'light',
}: {
  post: Post;
  onDeleted?: () => void;
  /** On a reel (white on the picture). */
  tone?: 'light' | 'dark';
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const isAdmin = useAdmin((s) => s.status === 'admin');
  const showComposer = useComposer((s) => s.show);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const setVisibility = async (v: Visibility) => {
    if (v === post.visibility) return;
    patchPost(queryClient, { ...post, visibility: v });
    setBusy(true);
    try {
      patchPost(
        queryClient,
        await updatePost(phone, post.id, {
          body: post.body,
          visibility: v,
          bg: post.bg,
          mood: post.mood,
        }),
      );
      toast(t('khawater.visibilitySaved', { who: t(`khawater.visibility.${v}`) }));
    } catch (e) {
      patchPost(queryClient, post);
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await deletePost(phone, post.id);
      removePost(queryClient, post.id);
      void queryClient.invalidateQueries({ queryKey: ['posts', 'question'] });
      setConfirm(false);
      toast(t('khawater.deleted'));
      onDeleted?.();
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const report = async (reason: string) => {
    setBusy(true);
    try {
      await reportPost(phone, { post: post.id }, reason);
      setOpen(false);
      toast(t('khawater.reported'));
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        aria-label={t('khawater.menu')}
        onClick={() => {
          setOpen(true);
        }}
        className={cn(
          "relative grid shrink-0 place-items-center rounded-full after:absolute after:-inset-1 after:content-['']",
          tone === 'dark'
            ? 'size-11 text-[28px] text-white drop-shadow-[0_1px_4px_rgb(0_0_0/0.55)] active:bg-white/15'
            : 'size-9 text-xl text-sub hover:bg-chip',
        )}
      >
        <span aria-hidden>⋯</span>
      </button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={t(
          post.mine ? 'khawater.myPost' : isAdmin ? 'khawater.admin.post' : 'khawater.report',
        )}
      >
        {isAdmin && open ? (
          <AdminPostTools
            post={post}
            onDone={() => {
              setOpen(false);
            }}
            onRemoved={() => {
              setOpen(false);
              onDeleted?.();
            }}
          />
        ) : null}
        {post.mine ? (
          <div className="flex flex-col gap-4 pb-4" aria-busy={busy}>
            <fieldset>
              <legend className="mb-2 text-sm font-bold">{t('khawater.whoSees')}</legend>
              <div className="flex flex-col gap-2">
                {VISIBILITIES.map((v) => (
                  <label
                    key={v}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 rounded-chip border p-3',
                      post.visibility === v ? 'border-air bg-read-soft' : 'border-line',
                    )}
                  >
                    <input
                      type="radio"
                      name={`vis-${post.id}`}
                      checked={post.visibility === v}
                      disabled={busy}
                      onChange={() => void setVisibility(v)}
                      className="size-5 accent-brand"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold">
                        {t(`khawater.visibility.${v}`)}
                      </span>
                      <span className="block text-xs text-sub">
                        {t(`khawater.visibilityHint.${v}`)}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  showComposer({ edit: post });
                }}
                className="h-12 rounded-chip bg-chip font-bold hover:bg-chip-hover"
              >
                ✏️ {t('khawater.edit')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setConfirm(true);
                }}
                className="h-12 rounded-chip bg-chip font-bold text-danger hover:bg-chip-hover"
              >
                🗑️ {t('khawater.delete')}
              </button>
            </div>
          </div>
        ) : isAdmin ? null : (
          <div className="flex flex-col gap-2 pb-4">
            <p className="text-sm text-sub">{t('khawater.reportHint')}</p>
            {REPORT_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                disabled={busy}
                onClick={() => void report(r)}
                className="h-12 rounded-chip bg-chip px-4 text-start font-bold hover:bg-chip-hover"
              >
                {t(`khawater.reasons.${r}`)}
              </button>
            ))}
          </div>
        )}
      </Sheet>
      <ConfirmSheet
        open={confirm}
        title={t('khawater.deleteTitle')}
        body={t('khawater.deleteBody')}
        confirmLabel={t('khawater.delete')}
        danger
        busy={busy}
        onConfirm={() => void remove()}
        onClose={() => {
          setConfirm(false);
        }}
      />
    </>
  );
}
