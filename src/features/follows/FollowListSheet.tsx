import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { followMany, getMemberFollowList, type FollowListKind } from '@/api/follows';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { MoreOnScroll } from '@/features/khawater/MoreOnScroll';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { FollowBadge, FollowButton } from './FollowButton';
import { MemberFace, MemberLink } from './MemberFace';
import { useActionableFirst } from './actionableFirst';
import { patchFollowing, useRefreshFollows } from './queries';

interface Owner {
  id: string;
  name: string;
  followers_count: number;
  following_count: number;
}

/** «متابعين» / «بيتابعهم» of another member, each with «تابع», to grow my network. */
export function FollowListSheet({
  member,
  kind,
  onClose,
}: {
  member: Owner;
  kind: FollowListKind | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<FollowListKind | null>(null);
  const current = tab ?? kind ?? 'followers';
  return (
    <Sheet
      open={kind !== null}
      onOpenChange={(o) => {
        if (!o) {
          setTab(null);
          onClose();
        }
      }}
      title={t('member.lists.title', { name: member.name })}
    >
      {kind !== null ? (
        <div className="-mx-4">
          <div role="tablist" className="flex border-b border-line text-sm font-extrabold">
            {(['followers', 'following'] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={current === k}
                onClick={() => {
                  setTab(k);
                }}
                className={cn(
                  'h-11 flex-1 border-b-[3px]',
                  current === k ? 'border-brand text-brand' : 'border-transparent text-sub',
                )}
              >
                {formatCount(k === 'followers' ? member.followers_count : member.following_count)}{' '}
                {t(`member.lists.${k}`)}
              </button>
            ))}
          </div>
          <List key={current} member={member} kind={current} onOpen={onClose} />
        </div>
      ) : null}
    </Sheet>
  );
}

function List({
  member,
  kind,
  onOpen,
}: {
  member: Owner;
  kind: FollowListKind;
  /** Opening someone's page closes the sheet. */
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  const refresh = useRefreshFollows();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const q = useInfiniteQuery({
    queryKey: ['member-profile', phone, member.id, 'list', kind],
    queryFn: ({ pageParam }) => getMemberFollowList(phone, member.id, kind, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.more ? all.length * 50 : undefined),
    enabled: Boolean(phone),
    staleTime: 30_000,
    retry: false,
  });
  const people = useActionableFirst(
    q.data?.pages.flatMap((p) => p.items) ?? [],
    `${member.id}:${kind}`,
  );
  const notYet = people.filter((p) => !p.me && !p.following).map((p) => p.id);

  const followAll = async () => {
    if (busy || notYet.length === 0) return;
    setBusy(true);
    try {
      const ids = notYet.slice(0, 50);
      const n = await followMany(phone, ids);
      patchFollowing(queryClient, ids, true);
      toast(t('member.lists.followedAll', { n: formatCount(n) }));
      await refresh();
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (q.isPending)
    return <p className="py-6 text-center text-sm text-sub">{t('common.loading')}</p>;
  if (q.isError) return <p className="py-6 text-center text-sm text-sub">{errorText(q.error)}</p>;
  if (people.length === 0)
    return (
      <p className="py-6 text-center text-sm text-sub">
        {t(kind === 'followers' ? 'member.lists.emptyFollowers' : 'member.lists.emptyFollowing', {
          name: member.name,
        })}
      </p>
    );
  return (
    <div className="pb-2">
      {notYet.length > 1 ? (
        <div className="px-4 pt-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              void followAll();
            }}
            className="h-10 w-full rounded-pill bg-brand text-sm font-extrabold text-white disabled:opacity-60"
          >
            {busy
              ? t('common.loading')
              : t('member.lists.followAll', { n: formatCount(Math.min(notYet.length, 50)) })}
          </button>
        </div>
      ) : null}
      <ul className="divide-y divide-line">
        {people.map((p) => (
          <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
            <MemberLink
              id={p.id}
              onClick={onOpen}
              className="flex min-w-0 flex-1 items-center gap-3"
            >
              <MemberFace card={p} size={44} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-bold">
                  {p.name}
                  {p.me ? ` (${t('birthday.you')})` : null}
                  {p.me ? null : <FollowBadge following={p.following} followsMe={p.follows_me} />}
                </span>
                {p.governorate ? (
                  <span className="block truncate text-xs text-sub">{p.governorate}</span>
                ) : null}
              </span>
            </MemberLink>
            {p.me ? null : <FollowButton member={p} small />}
          </li>
        ))}
      </ul>
      {q.hasNextPage ? (
        <MoreOnScroll
          busy={q.isFetchingNextPage}
          more={() => {
            if (!q.isFetchingNextPage) void q.fetchNextPage();
          }}
        />
      ) : null}
    </div>
  );
}
