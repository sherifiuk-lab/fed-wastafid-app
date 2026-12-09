import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { followMany, getFollowBack } from '@/api/follows';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { FollowButton } from './FollowButton';
import { MemberBadge } from './MemberBadge';
import { MemberFace, MemberLink } from './MemberFace';
import { useRefreshFollows } from './queries';

/** «بيتابعوك ولسه مابتتابعهمش»: opened from the 3-day reminder. */
export function FollowBackPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone);
  const refresh = useRefreshFollows();
  const q = useQuery({
    queryKey: ['follow-back', phone ?? ''],
    queryFn: () => getFollowBack(phone ?? ''),
    enabled: Boolean(phone),
    retry: false,
  });
  const [busy, setBusy] = useState(false);
  if (!phone) return <p className="py-10 text-center text-sm text-sub">{t('member.signIn')}</p>;
  const people = q.data ?? [];
  const left = people.filter((p) => !p.following);

  const all = async () => {
    setBusy(true);
    try {
      const n = await followMany(
        phone,
        left.map((p) => p.id),
      );
      toast(t('follows.back.done', { n: formatCount(n) }));
      await Promise.all([refresh(), q.refetch()]);
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-[70vh] flex-col bg-surface">
      <header className="flex items-center gap-2 border-b border-line px-2 py-2">
        <button
          type="button"
          aria-label={t('member.back')}
          onClick={() => void navigate(-1)}
          className="grid size-10 place-items-center rounded-full text-2xl hover:bg-chip"
        >
          ›
        </button>
        <h1 className="text-lg font-extrabold">{t('follows.back.title')}</h1>
      </header>
      <section className="flex flex-col items-center gap-2 px-6 pt-6 pb-4 text-center">
        <span aria-hidden className="text-5xl">
          🤝
        </span>
        <p className="text-base font-bold">
          {t('follows.back.lead', { n: formatCount(left.length) })}
        </p>
        <p className="text-sm text-sub">{t('follows.back.body')}</p>
        {left.length > 1 ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void all()}
            className="mt-2 h-12 rounded-pill bg-brand px-8 text-base font-extrabold text-white disabled:opacity-50"
          >
            {t('follows.back.all', { n: formatCount(left.length) })}
          </button>
        ) : null}
      </section>
      {q.isPending ? (
        <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>
      ) : people.length === 0 ? (
        <p className="px-6 py-8 text-center text-sm text-sub">{t('follows.back.none')}</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {people.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-3">
              <MemberLink id={p.id} className="flex min-w-0 flex-1 items-center gap-3">
                <MemberFace card={p} size={52} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[15px] font-bold">
                    <span className="truncate">{p.name}</span>
                    <MemberBadge badge={p.badge} />
                  </span>
                  <span className="block truncate text-xs text-sub">
                    {t('follows.followsYou')}
                    {p.governorate ? ` · ${p.governorate}` : ''}
                  </span>
                </span>
              </MemberLink>
              <FollowButton member={p} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
