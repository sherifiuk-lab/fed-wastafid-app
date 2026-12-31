import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getClipComments, type Post } from '@/api/posts';
import { Sheet } from '@/components/ui/Sheet';
import { useErrorText } from '@/features/account/useErrorText';
import { MemberFace, MemberLink } from '@/features/follows/MemberFace';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';

/**
 * What the broadcast had reached when this piece of it was posted. Apart from the post's own
 * numbers, which go on from there. The comments open.
 */
export function LiveNumbers({ post, live }: { post: string; live: NonNullable<Post['live']> }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const parts = (['viewers', 'taps', 'comments', 'shares'] as const).filter((k) => live[k] > 0);
  if (parts.length === 0) return null;
  return (
    <div
      role="group"
      aria-label={t('khawater.fromLive.label')}
      className="mx-4 mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-chip bg-chip px-3 py-1.5 text-[13px] font-bold"
    >
      <span className="text-danger">{t('khawater.fromLive.title')}</span>
      {parts.map((k) => {
        const text = t(`khawater.fromLive.${k}`, { n: formatCount(live[k]) });
        return k === 'comments' ? (
          <button
            key={k}
            type="button"
            onClick={() => {
              setOpen(true);
            }}
            className="-my-1 py-1 underline underline-offset-4"
          >
            {text}
          </button>
        ) : (
          <span key={k}>{text}</span>
        );
      })}
      <Sheet open={open} onOpenChange={setOpen} title={t('khawater.fromLive.commentsTitle')}>
        {open ? <Comments post={post} /> : null}
      </Sheet>
    </div>
  );
}

function Comments({ post }: { post: string }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  const q = useQuery({
    queryKey: ['posts', 'clip-comments', phone, post],
    queryFn: () => getClipComments(phone, post),
    retry: false,
  });
  if (!q.data)
    return (
      <p className="py-8 text-center text-sm text-sub">
        {q.isError ? errorText(q.error) : t('common.loading')}
      </p>
    );
  return (
    <ul className="flex flex-col gap-3 pb-4">
      {q.data.map((c) => (
        <li key={c.id} className="flex items-start gap-2.5">
          <MemberFace card={{ id: c.member, name: c.name, avatar: c.avatar }} size={34} />
          <div className="min-w-0 flex-1">
            <MemberLink id={c.member} className="text-sm font-bold">
              {c.name}
            </MemberLink>
            <p dir="auto" className="text-[15px] break-words">
              {c.body}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
