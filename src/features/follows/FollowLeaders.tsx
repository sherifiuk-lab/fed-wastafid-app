import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getFollowBoard } from '@/api/follows';
import { cn } from '@/components/ui/cn';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { BADGES, LADDER, badgeOf } from './badges';
import { MemberBadge } from './MemberBadge';
import { MemberFace, MemberLink } from './MemberFace';

const MEDALS = ['🥇', '🥈', '🥉'];

/** «الأكثر متابعة»: who gained the most followers this month (my governorate or all Egypt). */
export function FollowLeaders() {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone);
  const openAuth = useSession((s) => s.openAuth);
  const [scope, setScope] = useState<'governorate' | 'country'>('governorate');
  const q = useQuery({
    queryKey: ['follow-board', phone ?? '', scope],
    queryFn: () => getFollowBoard(phone ?? '', scope),
    enabled: Boolean(phone),
    staleTime: 120_000,
  });
  if (!phone)
    return (
      <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
        <p className="text-sm text-sub">{t('follows.board.signIn')}</p>
        <button
          type="button"
          onClick={() => openAuth()}
          className="h-11 rounded-pill bg-brand px-6 font-bold text-white"
        >
          {t('app.signIn')}
        </button>
      </div>
    );
  const b = q.data;
  const mine = badgeOf(b?.me.badge);
  return (
    <div className="flex flex-col">
      <div className="mx-4 mt-3 rounded-sheet bg-gradient-to-l from-brand to-brand-dark p-4 text-white">
        <p className="text-sm opacity-90">{t('follows.board.mine')}</p>
        <div className="mt-1 flex items-end justify-between gap-3">
          <p className="text-3xl font-extrabold tabular-nums">
            {b?.me.rank ? `#${formatCount(b.me.rank)}` : '—'}
          </p>
          <p className="text-sm font-bold">
            {t('follows.board.gained', { n: formatCount(b?.me.gained ?? 0) })}
          </p>
        </div>
        <p className="mt-2 text-xs opacity-90">
          {mine ? `${mine.emoji} ${t(`badges.${mine.key}`)} · ` : ''}
          {b?.me.next
            ? t('follows.board.next', { n: formatCount(b.me.next) })
            : t('follows.board.followers', { n: formatCount(b?.me.followers ?? 0) })}
        </p>
      </div>

      <ul aria-label={t('follows.board.ladder')} className="mx-4 mt-3 flex justify-between gap-1">
        {LADDER.map((k) => (
          <li
            key={k}
            className="flex flex-1 flex-col items-center gap-0.5 rounded-chip py-2 text-center"
            style={{ background: BADGES[k].bg, color: BADGES[k].fg }}
          >
            <span aria-hidden className="text-xl">
              {BADGES[k].emoji}
            </span>
            <span className="text-[10px] font-bold leading-tight">{t(`badges.${k}`)}</span>
          </li>
        ))}
      </ul>

      <div role="tablist" className="mx-4 mt-4 flex rounded-pill bg-chip p-1 text-sm font-bold">
        {(['governorate', 'country'] as const).map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={scope === s}
            onClick={() => {
              setScope(s);
            }}
            className={cn(
              'h-9 flex-1 rounded-pill',
              scope === s ? 'bg-surface text-ink shadow-sm' : 'text-sub',
            )}
          >
            {s === 'governorate' && b?.governorate ? b.governorate : t(`follows.board.scope.${s}`)}
          </button>
        ))}
      </div>
      <p className="px-4 pt-2 text-xs text-sub">{t('follows.board.hint')}</p>

      {q.isPending ? (
        <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>
      ) : !b?.top.length ? (
        <p className="py-8 text-center text-sm text-sub">{t('follows.board.empty')}</p>
      ) : (
        <ol className="mt-1 divide-y divide-line">
          {b.top.map((r) => (
            <li
              key={r.id}
              className={cn('flex items-center gap-3 px-4 py-2.5', r.me && 'bg-gold-soft')}
            >
              <span className="w-8 shrink-0 text-center text-lg font-bold tabular-nums">
                {MEDALS[r.rank - 1] ?? `#${String(r.rank)}`}
              </span>
              <MemberLink id={r.id} className="flex min-w-0 flex-1 items-center gap-3">
                <MemberFace card={r} size={44} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 font-bold">
                    <span className="truncate">{r.name}</span>
                    <MemberBadge badge={r.badge} />
                  </span>
                  <span className="block truncate text-xs text-sub">
                    {t('follows.board.followers', { n: formatCount(r.followers) })}
                    {scope === 'country' && r.governorate ? ` · ${r.governorate}` : ''}
                  </span>
                </span>
              </MemberLink>
              <span
                dir="ltr"
                className="shrink-0 rounded-pill bg-read-soft px-2.5 py-1 text-xs font-extrabold text-read tabular-nums"
              >
                +{formatCount(r.gained)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
