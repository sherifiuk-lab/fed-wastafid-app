import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  adminDeletePost,
  adminHidePost,
  adminKeepPost,
  adminPinPost,
  getAdminPostInfo,
  type Post,
} from '@/api/posts';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { cn } from '@/components/ui/cn';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { formatCount } from '@/lib/format';
import { removePost } from './queries';

const ROW =
  'flex min-h-12 items-center rounded-chip bg-chip px-4 py-2 text-start font-bold hover:bg-chip-hover disabled:opacity-60';

/** The admin's part of ⋯ on a post. The database checks every one of these again. */
export function AdminPostTools({
  post,
  onDone,
  onRemoved,
}: {
  post: Post;
  /** Something was done that leaves the post in place. */
  onDone: () => void;
  /** The post left the feed (hidden or deleted). */
  onRemoved: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = useState<'hide' | 'delete' | null>(null);
  const q = useQuery({
    queryKey: ['admin', 'post', post.id],
    queryFn: () => getAdminPostInfo(post.id),
    staleTime: 0,
  });
  const run = useAdminMutation(
    ({ act }: { act: () => Promise<unknown>; done: string }) => act(),
    ({ done }) => done,
  );
  const info = q.data;
  const off = run.isPending;
  const stay = (act: () => Promise<unknown>, done: string) => {
    run.mutate({ act, done }, { onSuccess: onDone });
  };
  const leave = (act: () => Promise<unknown>, done: string) => {
    run.mutate(
      { act, done },
      {
        onSuccess: () => {
          setConfirm(null);
          removePost(queryClient, post.id);
          onRemoved();
        },
      },
    );
  };

  return (
    <section aria-label={t('khawater.admin.title')} className="flex flex-col gap-2 pb-4">
      <h3 className="text-sm font-bold">🛡️ {t('khawater.admin.title')}</h3>
      {info ? (
        <>
          {info.pinned || (info.public && !info.hidden) ? (
            <button
              type="button"
              disabled={off}
              className={ROW}
              onClick={() => {
                stay(
                  () => adminPinPost(post.id, !info.pinned),
                  t(info.pinned ? 'admin.khawater.unpinnedDone' : 'admin.khawater.pinnedDone'),
                );
              }}
            >
              📌 {t(info.pinned ? 'khawater.admin.unpin' : 'khawater.admin.pin')}
            </button>
          ) : null}
          {info.media ? (
            <button
              type="button"
              disabled={off}
              className={ROW}
              onClick={() => {
                stay(
                  () => adminKeepPost(post.id, !info.kept),
                  t(info.kept ? 'khawater.admin.unkeptDone' : 'khawater.admin.keptDone'),
                );
              }}
            >
              <span>
                ♾️ {t(info.kept ? 'khawater.admin.unkeep' : 'khawater.admin.keep')}
                <span className="block text-xs font-normal text-sub">
                  {t(info.kept ? 'khawater.admin.unkeepHint' : 'khawater.admin.keepHint')}
                </span>
              </span>
            </button>
          ) : null}
          {info.reports > 0 && !info.hidden ? (
            <button
              type="button"
              disabled={off}
              className={ROW}
              onClick={() => {
                stay(() => adminHidePost(post.id, false), t('khawater.admin.clearedDone'));
              }}
            >
              ✅ {t('khawater.admin.clear', { n: formatCount(info.reports) })}
            </button>
          ) : null}
          <Link to={`/admin/registered?q=${info.phone}`} className={ROW}>
            👤 {t('khawater.admin.member')}
          </Link>
          <div className={cn('grid gap-2', !post.mine && 'grid-cols-2')}>
            <button
              type="button"
              disabled={off}
              className={ROW}
              onClick={() => {
                if (info.hidden)
                  stay(() => adminHidePost(post.id, false), t('admin.khawater.shownDone'));
                else setConfirm('hide');
              }}
            >
              {info.hidden ? `👁️ ${t('admin.khawater.show')}` : `🙈 ${t('admin.khawater.hide')}`}
            </button>
            {post.mine ? null : (
              <button
                type="button"
                disabled={off}
                className={cn(ROW, 'text-danger')}
                onClick={() => {
                  setConfirm('delete');
                }}
              >
                🗑️ {t('khawater.delete')}
              </button>
            )}
          </div>
        </>
      ) : (
        <p role="status" className="py-4 text-center text-sm text-sub">
          {q.isError ? t('khawater.admin.failed') : t('common.loading')}
        </p>
      )}
      <ConfirmSheet
        open={confirm !== null}
        title={t(confirm === 'delete' ? 'khawater.admin.deleteTitle' : 'khawater.admin.hideTitle')}
        body={t(confirm === 'delete' ? 'khawater.admin.deleteBody' : 'khawater.admin.hideBody')}
        confirmLabel={t(confirm === 'delete' ? 'khawater.delete' : 'admin.khawater.hide')}
        danger
        busy={off}
        onConfirm={() => {
          if (confirm === 'delete')
            leave(() => adminDeletePost(post.id), t('khawater.admin.deletedDone'));
          else leave(() => adminHidePost(post.id, true), t('admin.khawater.hiddenDone'));
        }}
        onClose={() => {
          setConfirm(null);
        }}
      />
    </section>
  );
}
