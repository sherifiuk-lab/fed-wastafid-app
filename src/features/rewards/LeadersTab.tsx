import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getLeaderboard } from '@/api/engagement';
import { Avatar } from '@/components/ui/Avatar';
import { SelectField } from '@/components/ui/Field';
import { GOVERNORATES } from '@/lib/governorates';
import { formatCount } from '@/lib/format';
import { cn } from '@/components/ui/cn';
import { FollowLeaders } from '@/features/follows/FollowLeaders';

const MEDALS = ['🥇', '🥈', '🥉'];

/** «الأبطال»: النقاط | الأكثر متابعة. */
export function LeadersTab() {
  const { t } = useTranslation();
  const [board, setBoard] = useState<'points' | 'follows'>(() =>
    window.location.hash.includes('board=follows') ? 'follows' : 'points',
  );
  return (
    <div className="flex flex-col">
      <div role="tablist" aria-label={t('leaders.title')} className="flex gap-2 px-4 pt-4">
        {(['points', 'follows'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={board === k}
            onClick={() => {
              setBoard(k);
            }}
            className="h-10 flex-1 rounded-pill bg-chip text-sm font-bold aria-selected:bg-primary aria-selected:text-on-primary"
          >
            {t(`leaders.boards.${k}`)}
          </button>
        ))}
      </div>
      {board === 'points' ? <PointsLeaders /> : <FollowLeaders />}
    </div>
  );
}

/** Who earned the most by sharing this month, all Egypt or one governorate. */
function PointsLeaders() {
  const { t } = useTranslation();
  const [governorate, setGovernorate] = useState('');
  const q = useQuery({
    queryKey: ['leaderboard', governorate],
    queryFn: () => getLeaderboard(governorate),
    // Up to 20 profile photos per call: the board moves slowly, so look every 5 minutes.
    staleTime: 120_000,
    refetchInterval: 300_000,
  });
  const board = q.data;
  const inTop = board?.top.some((r) => r.me) ?? false;
  return (
    <div className="flex flex-col gap-3 ps-4 pe-4 py-4">
      <div>
        <h2 className="text-lg font-bold">{t('leaders.title')}</h2>
        <p className="text-sm text-sub">{t('leaders.subtitle')}</p>
      </div>
      {board?.prize ? (
        <p className="rounded-chip bg-gold-soft px-3 py-2 text-sm font-semibold text-gold-ink">
          🏆 {t('leaders.prize', { prize: board.prize })}
        </p>
      ) : null}
      <SelectField
        label={t('leaders.governorate')}
        placeholder={t('leaders.allEgypt')}
        options={GOVERNORATES}
        value={governorate}
        onChange={(e) => setGovernorate(e.target.value)}
      />
      {q.isPending ? (
        <p className="py-6 text-center text-sm text-sub">{t('common.loading')}</p>
      ) : !board?.top.length ? (
        <p className="py-6 text-center text-sm text-sub">{t('leaders.empty')}</p>
      ) : (
        <ol className="divide-y divide-line">
          {board.top.map((r) => (
            <li
              key={`${String(r.rank)}-${r.name}-${r.governorate}`}
              className={cn(
                'flex items-center gap-3 py-2.5',
                r.me && 'rounded-chip bg-gold-soft ps-2 pe-2',
              )}
            >
              <span className="w-8 shrink-0 text-center text-lg font-bold tabular-nums">
                {MEDALS[r.rank - 1] ?? `#${String(r.rank)}`}
              </span>
              <Avatar
                name={r.name}
                seed={r.name + r.governorate}
                src={r.avatar || undefined}
                size={36}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  {r.name}
                  {r.me ? ` (${t('leaders.you')})` : ''}
                </p>
                {r.governorate ? <p className="text-xs text-sub">{r.governorate}</p> : null}
              </div>
              <span className="shrink-0 text-sm font-bold tabular-nums">
                {t('leaders.points', { count: formatCount(r.score) })}
              </span>
            </li>
          ))}
        </ol>
      )}
      {board?.me && !inTop ? (
        <p className="rounded-chip bg-chip px-3 py-2 text-sm">
          {t('leaders.myRank', { rank: board.me.rank, points: formatCount(board.me.score) })}
        </p>
      ) : null}
    </div>
  );
}
