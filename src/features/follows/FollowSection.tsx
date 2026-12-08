import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { blockMember, removeFollower, type MemberCard } from '@/api/follows';
import { PersonIcon } from '@/components/icons';
import { Avatar } from '@/components/ui/Avatar';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { FollowBadge, FollowButton } from './FollowButton';
import { useFollowSuggestions, useMyFollows, useRefreshFollows } from './queries';

type ListKey = 'followers' | 'following' | 'friends';

function Face({ card, size = 40 }: { card: MemberCard; size?: number }) {
  return card.avatar ? (
    <Avatar name={card.name} seed={card.id} src={card.avatar} size={size} />
  ) : (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full bg-chip text-sub"
      style={{ width: size, height: size }}
    >
      <PersonIcon size={Math.round(size * 0.55)} />
    </span>
  );
}

function Row({
  card,
  onRemove,
  onBlock,
}: {
  card: MemberCard;
  onRemove?: ((c: MemberCard) => void) | undefined;
  onBlock?: ((c: MemberCard) => void) | undefined;
}) {
  const { t } = useTranslation();
  return (
    <li className="flex items-center gap-3 py-2.5">
      <Face card={card} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold">
          {card.name}
          <FollowBadge following={card.following} followsMe={card.follows_me} />
        </p>
        <p className="truncate text-xs text-sub">{card.governorate}</p>
        {onRemove || onBlock ? (
          <p className="mt-0.5 flex gap-3 text-xs">
            {onRemove ? (
              <button
                type="button"
                className="relative text-sub underline after:absolute after:-inset-2 after:content-['']"
                onClick={() => {
                  onRemove(card);
                }}
              >
                {t('follows.remove')}
              </button>
            ) : null}
            {onBlock ? (
              <button
                type="button"
                className="relative text-danger underline after:absolute after:-inset-2 after:content-['']"
                onClick={() => {
                  onBlock(card);
                }}
              >
                {t('follows.block')}
              </button>
            ) : null}
          </p>
        ) : null}
      </div>
      <FollowButton member={card} small />
    </li>
  );
}

/** «بيتابعوني / بتابعهم / أصحاب» on «شجرتي», and «ناس تعرفهم». */
export function FollowSection() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone);
  const follows = useMyFollows();
  const suggestions = useFollowSuggestions();
  const refresh = useRefreshFollows();
  const [open, setOpen] = useState<ListKey | null>(null);
  const [blocking, setBlocking] = useState<MemberCard | null>(null);
  const [busy, setBusy] = useState(false);
  const data = follows.data;
  // An older database without follows: nothing to show.
  if (!phone || !data) return null;

  const lists: Record<ListKey, MemberCard[]> = {
    followers: data.followers,
    following: data.following,
    friends: data.following.filter((c) => c.follows_me),
  };
  const counts: Record<ListKey, number> = {
    followers: data.followers_count,
    following: data.following_count,
    friends: data.friends_count,
  };
  const remove = async (c: MemberCard) => {
    try {
      await removeFollower(phone, c.id);
      toast(t('follows.removed', { name: c.name }));
      void refresh();
    } catch (e) {
      toastError(errorText(e));
    }
  };
  const block = async () => {
    if (!blocking) return;
    setBusy(true);
    try {
      await blockMember(phone, blocking.id);
      toast(t('follows.blocked', { name: blocking.name }));
      setBlocking(null);
      void refresh();
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const people = suggestions.data ?? [];

  return (
    <>
      <section className="flex gap-2 ps-4 pe-4 py-3">
        {(['followers', 'following', 'friends'] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setOpen(k);
            }}
            className="flex flex-1 flex-col items-center gap-0.5 rounded-chip bg-chip py-2.5 hover:bg-chip-hover"
          >
            <span className="text-xl font-bold tabular-nums">{formatCount(counts[k])}</span>
            <span className="text-xs text-sub">{t(`follows.tabs.${k}`)}</span>
          </button>
        ))}
      </section>

      {people.length > 0 ? (
        <section className="ps-4 pe-4 py-3">
          <h3 className="mb-2 text-base font-bold">{t('follows.suggestionsTitle')}</h3>
          <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
            {people.map((c) => (
              <li
                key={c.id}
                className="flex w-36 shrink-0 flex-col items-center gap-1.5 rounded-chip bg-chip p-3 text-center"
              >
                <Face card={c} size={56} />
                <p className="w-full truncate text-sm font-bold">{c.name}</p>
                <p className="w-full truncate text-xs text-sub">
                  {c.follows_me
                    ? t('follows.followsYou')
                    : c.source === 'contact'
                      ? t('follows.fromContacts')
                      : t('follows.fromTree')}
                </p>
                <FollowButton member={c} small />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Sheet
        open={open !== null}
        onOpenChange={(o) => {
          if (!o) setOpen(null);
        }}
        title={open ? t(`follows.tabs.${open}`) : ''}
      >
        {open && lists[open].length === 0 ? (
          <p className="pb-4 text-sm text-sub">{t(`follows.empty.${open}`)}</p>
        ) : open ? (
          <ul className="divide-y divide-line pb-2">
            {lists[open].map((c) => (
              <Row
                key={c.id}
                card={c}
                onRemove={
                  open === 'followers'
                    ? (x) => {
                        void remove(x);
                      }
                    : undefined
                }
                onBlock={
                  open === 'followers'
                    ? (x) => {
                        setOpen(null);
                        setBlocking(x);
                      }
                    : undefined
                }
              />
            ))}
          </ul>
        ) : null}
      </Sheet>
      <ConfirmSheet
        open={blocking !== null}
        title={t('follows.blockTitle', { name: blocking?.name ?? '' })}
        body={t('follows.blockBody')}
        confirmLabel={t('follows.block')}
        danger
        busy={busy}
        onConfirm={() => {
          void block();
        }}
        onClose={() => {
          setBlocking(null);
        }}
      />
    </>
  );
}
