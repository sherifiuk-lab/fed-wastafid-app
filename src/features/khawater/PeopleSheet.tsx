import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getPostPeople, type Post } from '@/api/posts';
import { Sheet } from '@/components/ui/Sheet';
import { useErrorText } from '@/features/account/useErrorText';
import { FollowButton } from '@/features/follows/FollowButton';
import { MemberFace, MemberLink } from '@/features/follows/MemberFace';
import { useSession } from '@/state/session';

/** Who reacted (anyone), or who read it (the author only). */
export function PeopleSheet({
  post,
  kind,
  onClose,
}: {
  post: Post;
  kind: 'reactions' | 'reads' | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  const q = useQuery({
    queryKey: ['posts', 'people', phone, post.id, kind],
    queryFn: () => getPostPeople(phone, post.id, kind ?? 'reactions'),
    enabled: Boolean(kind && phone),
    retry: false,
  });
  const people = q.data ?? [];
  return (
    <Sheet
      open={kind !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={kind === 'reads' ? t('khawater.readers') : t('khawater.reactors')}
    >
      {q.isPending ? (
        <p className="py-6 text-center text-sm text-sub">{t('common.loading')}</p>
      ) : q.isError ? (
        <p className="py-6 text-center text-sm text-sub">{errorText(q.error)}</p>
      ) : people.length === 0 ? (
        <p className="py-6 text-center text-sm text-sub">{t('khawater.nobodyYet')}</p>
      ) : (
        <ul className="divide-y divide-line pb-2">
          {people.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2.5">
              <MemberLink id={p.id} className="flex min-w-0 flex-1 items-center gap-3">
                <span className="relative">
                  <MemberFace card={p} />
                  {p.kinds.length ? (
                    <span aria-hidden className="absolute -bottom-1 -start-1 text-sm">
                      {p.kinds.includes('love') ? '❤️' : '👍'}
                    </span>
                  ) : null}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold">{p.name}</span>
                  {p.governorate ? (
                    <span className="block truncate text-xs text-sub">{p.governorate}</span>
                  ) : null}
                </span>
              </MemberLink>
              {p.me ? null : <FollowButton member={p} small />}
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
