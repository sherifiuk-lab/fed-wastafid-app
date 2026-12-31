import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { followMany, type MemberCard } from '@/api/follows';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { firstName, formatCount } from '@/lib/format';
import { useGateOpen } from '@/features/profile/gate';
import { useSession } from '@/state/session';
import { FollowButton } from './FollowButton';
import { MemberBadge } from './MemberBadge';
import { MemberFace } from './MemberFace';
import { useOnboarding } from './onboarding';
import { useFollowSuggestions, useRefreshFollows } from './queries';

/** Why someone is suggested, in a few words. */
export function SuggestionReason({ card }: { card: MemberCard }) {
  const { t } = useTranslation();
  const key = card.source ?? 'popular';
  return (
    <>
      {card.mutual && card.mutual > 1
        ? t('follows.why.mutual', { n: formatCount(card.mutual) })
        : t(`follows.why.${key}` as 'follows.why.popular', {
            defaultValue: t('follows.why.popular'),
          })}
      {card.governorate ? ` · ${card.governorate}` : ''}
    </>
  );
}

/** Right after signing up: «تابع ناس تعرفهم» with «تابع الكل», like the big social apps. */
export function OnboardingFollow() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const account = useSession((s) => s.account);
  const gate = useGateOpen();
  const authOpen = useSession((s) => Boolean(s.auth));
  const open = useOnboarding((s) => s.open) && !gate && !authOpen;
  const inviter = useOnboarding((s) => s.inviter);
  const close = useOnboarding((s) => s.close);
  const suggestions = useFollowSuggestions();
  const refresh = useRefreshFollows();
  const [busy, setBusy] = useState(false);
  if (!account) return null;
  const people = (suggestions.data ?? []).slice(0, 12);
  const left = people.filter((p) => !p.following);

  const followAll = async () => {
    setBusy(true);
    try {
      const n = await followMany(
        account.phone,
        left.map((p) => p.id),
      );
      await refresh();
      toast(t('follows.onboarding.done', { n: formatCount(n) }));
      close();
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) close();
      }}
      title={t('follows.onboarding.title', { name: firstName(account.name) })}
      description={t('follows.onboarding.body')}
    >
      <div className="-mx-4 flex flex-col">
        {inviter ? (
          <div className="mx-4 mb-2 flex items-center gap-3 rounded-sheet bg-read-soft p-3">
            <span
              aria-hidden
              className="grid size-11 place-items-center rounded-full bg-gold text-xl"
            >
              🤝
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold">{inviter}</span>
              <span className="block text-xs font-bold text-read">
                {t('follows.onboarding.inviter')}
              </span>
            </span>
          </div>
        ) : null}
        <h3 className="px-4 pt-2 pb-1 text-sm font-extrabold">{t('follows.suggestionsTitle')}</h3>
        {suggestions.isPending ? (
          <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>
        ) : people.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-sub">{t('follows.onboarding.none')}</p>
        ) : (
          <ul>
            {people.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                <MemberFace card={p} size={48} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[15px] font-bold">
                    <span className="truncate">{p.name}</span>
                    <MemberBadge badge={p.badge} />
                  </span>
                  <span className="block truncate text-xs text-sub">
                    <SuggestionReason card={p} />
                  </span>
                </span>
                <FollowButton member={p} />
              </li>
            ))}
          </ul>
        )}
        <div className="sticky bottom-0 mt-2 flex gap-2 border-t border-line bg-surface px-4 pt-3">
          <button
            type="button"
            disabled={busy || left.length === 0}
            onClick={() => void followAll()}
            className="h-12 flex-1 rounded-pill bg-primary text-base font-extrabold text-on-primary disabled:opacity-40"
          >
            {t('follows.onboarding.all', { n: formatCount(left.length) })}
          </button>
          <button
            type="button"
            onClick={close}
            className="h-12 rounded-pill border border-line px-5 font-bold"
          >
            {t('follows.onboarding.later')}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
