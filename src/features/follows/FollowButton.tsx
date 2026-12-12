import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { followMember } from '@/api/follows';
import { toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { useSession } from '@/state/session';
import { patchFollowing, useRefreshFollows } from './queries';

export interface FollowTarget {
  id: string;
  name: string;
  following: boolean;
  follows_me: boolean;
}

/** «تابع» → «متابَع ✓», or «تابعه برضه» when they already follow me. Tapping again unfollows. */
export function FollowButton({
  member,
  small = false,
  onBrand = false,
}: {
  member: FollowTarget;
  small?: boolean;
  /** On the profile page: a wide, solid green button to follow, a calm outline once followed. */
  onBrand?: boolean;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone);
  const refresh = useRefreshFollows();
  const queryClient = useQueryClient();
  // The state I chose (and the server confirmed). It stays until the list I came from
  // says the same, so a list that isn't refreshed (notifications, reactions) can't flip it back.
  const [pending, setPending] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  if (pending !== null && pending === member.following && !busy) setPending(null);
  const following = pending ?? member.following;
  const [bump, setBump] = useState(0);
  if (!phone) return null;

  const label = following
    ? t('follows.following')
    : member.follows_me
      ? t('follows.followBack')
      : t('follows.follow');
  const toggle = async () => {
    const next = !following;
    setPending(next);
    setBump((n) => n + 1);
    setBusy(true);
    // Only this member's rows change, right away; nothing reloads.
    patchFollowing(queryClient, [member.id], next);
    try {
      const card = await followMember(phone, member.id, next);
      setPending(card.following);
      if (card.following !== next) patchFollowing(queryClient, [member.id], card.following);
      void refresh();
    } catch (e) {
      patchFollowing(queryClient, [member.id], !next);
      setPending(null);
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      key={bump}
      type="button"
      aria-pressed={following}
      aria-label={`${label} ${member.name}`}
      disabled={busy}
      onClick={() => {
        void toggle();
      }}
      className={`relative inline-flex shrink-0 items-center justify-center rounded-pill font-bold whitespace-nowrap transition-colors after:absolute after:-inset-1 after:content-[''] ${
        small
          ? 'h-8 px-3 text-xs'
          : onBrand
            ? 'h-12 w-full max-w-xs gap-2 px-8 text-base shadow-sm'
            : 'h-9 px-3.5 text-sm'
      } ${bump ? 'fw-press' : ''} ${
        onBrand
          ? following
            ? 'border-2 border-brand bg-surface text-brand'
            : 'bg-brand text-white hover:opacity-90'
          : following
            ? 'border border-line bg-surface text-ink'
            : 'bg-brand text-white hover:opacity-90'
      }`}
    >
      {label}
    </button>
  );
}

/** «أصحاب» when we follow each other, «بيتابعك» when only they do. */
export function FollowBadge({ following, followsMe }: { following: boolean; followsMe: boolean }) {
  const { t } = useTranslation();
  if (following && followsMe)
    return (
      <span className="ms-1.5 rounded-chip bg-[#d9f3ea] px-1.5 align-middle text-xs font-bold text-[#005c4b]">
        {t('follows.friends')}
      </span>
    );
  if (followsMe)
    return (
      <span className="ms-1.5 rounded-chip bg-gold-soft px-1.5 align-middle text-xs font-bold text-gold-ink">
        {t('follows.followsYou')}
      </span>
    );
  return null;
}
