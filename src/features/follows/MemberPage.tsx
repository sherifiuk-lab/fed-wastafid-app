import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate, useParams } from 'react-router';
import type { ProfileCard } from '@/api/follows';
import { Button } from '@/components/ui/Button';
import { useErrorText } from '@/features/account/useErrorText';
import { CakeMark } from '@/features/birthday/CakeMark';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { FollowBadge, FollowButton } from './FollowButton';
import { MemberFace, MemberLink } from './MemberFace';
import { useMemberProfile } from './queries';

function TreeRow({ card }: { card: ProfileCard }) {
  const { t } = useTranslation();
  return (
    <li className="flex items-center gap-3 py-2.5">
      <MemberLink id={card.id} className="flex min-w-0 flex-1 items-center gap-3">
        <MemberFace card={card} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold">
            {card.name}
            {card.me ? ` (${t('birthday.you')})` : null}
            {card.me ? null : (
              <FollowBadge following={card.following} followsMe={card.follows_me} />
            )}
          </span>
          {card.governorate ? (
            <span className="block truncate text-xs text-sub">{card.governorate}</span>
          ) : null}
        </span>
      </MemberLink>
      {card.me ? null : <FollowButton member={card} small />}
    </li>
  );
}

/** «بروفايل العضو»: any registered member, followed or not, and the people in their tree. */
export function MemberPage() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const { id = '' } = useParams();
  const phone = useSession((s) => s.account?.phone);
  const q = useMemberProfile(id);
  const p = q.data;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  if (!phone) return <p className="py-10 text-center text-sm text-sub">{t('member.signIn')}</p>;
  if (p?.me) return <Navigate to="/tree" replace />;
  if (q.isPending)
    return <p className="py-10 text-center text-sm text-sub">{t('common.loading')}</p>;
  if (!p)
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        <p className="text-sm text-sub">{errorText(q.error)}</p>
        <Button
          variant="secondary"
          onClick={() => {
            void navigate(-1);
          }}
        >
          {t('member.back')}
        </Button>
      </div>
    );

  const friends = p.following && p.follows_me;
  const iKnow = p.tree.filter((c) => c.following && !c.me).length;
  const stats = [
    { key: 'followers', value: p.followers_count },
    { key: 'following', value: p.following_count },
    { key: 'tree', value: p.tree.length },
  ] as const;
  const joined = p.joined_at
    ? new Date(p.joined_at).toLocaleDateString('ar-EG', {
        timeZone: 'Africa/Cairo',
        month: 'long',
        year: 'numeric',
      })
    : '';

  return (
    <div className="flex flex-col gap-4 pb-4">
      <section className="relative border-b border-line bg-surface px-4 pt-3 pb-5 text-center">
        <button
          type="button"
          aria-label={t('member.back')}
          onClick={() => {
            void navigate(-1);
          }}
          className="relative flex h-10 items-center gap-1.5 rounded-pill border border-line bg-surface ps-3 pe-4 text-sm font-bold text-ink shadow-sm transition-colors hover:bg-chip after:absolute after:-inset-1 after:content-['']"
        >
          <span aria-hidden className="text-lg leading-none">
            ›
          </span>
          {t('member.back')}
        </button>
        <div className="mt-1 flex flex-col items-center">
          <span className={`rounded-full p-1 ${friends ? 'bg-gold fw-glow' : 'bg-line'}`}>
            <span className="block rounded-full bg-surface p-0.5">
              <MemberFace card={p} size={96} />
            </span>
          </span>
          <h2 className="mt-3 flex items-center text-2xl font-extrabold text-ink">
            {p.name}
            {p.birthday ? <CakeMark /> : null}
          </h2>
          {p.governorate ? <p className="mt-0.5 text-sm text-sub">{p.governorate}</p> : null}
          {friends ? (
            <p className="mt-2 rounded-pill bg-gold px-3 py-0.5 text-xs font-bold text-gold-ink">
              {t('member.friends')}
            </p>
          ) : p.follows_me ? (
            <p className="mt-2 rounded-pill bg-chip px-3 py-0.5 text-xs font-bold text-ink">
              {t('member.followsYou')}
            </p>
          ) : null}
        </div>

        <dl className="mt-5 flex divide-x divide-line rounded-sheet border border-line rtl:divide-x-reverse">
          {stats.map((s) => (
            <div key={s.key} className="flex flex-1 flex-col-reverse gap-0.5 py-3">
              <dt className="text-xs text-sub">{t(`member.stats.${s.key}`)}</dt>
              <dd className="text-2xl font-extrabold tabular-nums text-brand">
                {formatCount(s.value)}
              </dd>
            </div>
          ))}
        </dl>

        <div className="mt-5 flex justify-center">
          <FollowButton member={p} onBrand />
        </div>
        {joined ? (
          <p className="mt-3 text-xs text-sub">{t('member.joined', { date: joined })}</p>
        ) : null}
      </section>

      <div className="px-4">
        <section>
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-base font-bold">{t('member.treeTitle', { name: p.name })}</h3>
            {iKnow > 0 ? (
              <span className="text-xs text-sub">
                {t('member.youFollow', { n: formatCount(iKnow) })}
              </span>
            ) : null}
          </div>
          {p.tree.length === 0 ? (
            <p className="mt-3 rounded-chip bg-chip p-4 text-center text-sm text-sub">
              {t('member.treeEmpty')}
            </p>
          ) : (
            <ul className="mt-1 divide-y divide-line">
              {p.tree.map((c) => (
                <TreeRow key={c.id} card={c} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
