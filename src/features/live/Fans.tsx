import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getLiveFans, type LiveState } from '@/api/live';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { MemberFace } from '@/features/follows/MemberFace';
import { formatCompact, formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { Ring } from './LiveBadge';
import { Heart } from './LiveIcons';

const PODIUM = [
  { ring: 'ring-[#f2b100]', step: 'h-24 bg-[#f2b100]' },
  { ring: 'ring-[#ff8a3d]', step: 'h-16 bg-[#ff8a3d]' },
  { ring: 'ring-[#00a884]', step: 'h-11 bg-[#00a884]' },
];

/** All taps so far with the faces of the first three; opens «الأعلى تفاعلًا». */
export function Fans({ id, state }: { id: string; state: LiveState }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const total = Object.values(state.reactions).reduce((a, b) => a + b, 0);
  return (
    <>
      <button
        type="button"
        aria-label={t('live.fansOpen', { n: formatCount(total) })}
        onClick={() => {
          setOpen(true);
        }}
        className="flex h-11 shrink-0 items-center gap-1.5 rounded-pill bg-stage/70 px-2 text-xs font-bold tabular-nums hover:bg-stage"
      >
        <span aria-hidden className="flex -space-x-2 rtl:space-x-reverse">
          {state.fans.slice(0, 2).map((f, i) => (
            <span
              key={f.id}
              className={cn('rounded-full ring-2', i === 0 ? 'ring-[#f2b100]' : 'ring-white')}
            >
              <MemberFace card={f} size={26} />
            </span>
          ))}
        </span>
        <span aria-hidden className="flex items-center gap-1">
          {formatCompact(total)}
          <Heart size={16} className="text-[#ff4d6d]" />
        </span>
      </button>
      <FansSheet
        id={id}
        open={open}
        onClose={() => {
          setOpen(false);
        }}
      />
    </>
  );
}

function FansSheet({ id, open, onClose }: { id: string; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone ?? '');
  const q = useQuery({
    queryKey: ['live', 'fans', id, phone],
    queryFn: () => getLiveFans(phone, id),
    enabled: open,
    refetchInterval: 5000,
  });
  const d = q.data;
  const rules = d
    ? [
        d.like > 0 && t('live.ruleLike', { per: formatCount(d.per_taps), n: formatCount(d.like) }),
        d.watch > 0 &&
          t('live.ruleWatch', { per: formatCount(d.per_minutes), n: formatCount(d.watch) }),
      ].filter((r) => r !== false)
    : [];
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('live.fans')}
    >
      {d ? (
        <>
          {d.fans.length > 0 ? (
            <ol aria-label={t('live.fans')} className="flex flex-wrap items-end gap-x-2.5">
              {d.fans.map((f, i) =>
                i < 3 ? (
                  <li
                    key={f.id}
                    // First in the middle, second to its right, third to its left.
                    className={cn(
                      'mb-2 flex min-w-0 flex-1 basis-[28%] flex-col items-center gap-1.5 border-b-[3px] border-ink text-sm font-bold',
                      ['order-2', 'order-1', 'order-3'][i],
                    )}
                  >
                    <span className={cn('rounded-full ring-4', PODIUM[i]?.ring)}>
                      <MemberFace card={f} size={i === 0 ? 72 : 56} />
                    </span>
                    <span className="max-w-full truncate">{f.mine ? t('live.you') : f.name}</span>
                    <span
                      className={cn(
                        'grid w-full place-items-center rounded-t-[18px] text-lg font-extrabold text-[#0f0f0f] tabular-nums',
                        PODIUM[i]?.step,
                      )}
                    >
                      {formatCount(f.taps)}
                    </span>
                  </li>
                ) : (
                  <li
                    key={f.id}
                    className={cn(
                      'order-4 flex min-h-13 w-full items-center gap-3 rounded-chip px-2 text-sm font-bold',
                      f.mine && 'bg-chip',
                    )}
                  >
                    <span className="w-6 shrink-0 text-sub tabular-nums">{i + 1}</span>
                    <MemberFace card={f} size={38} />
                    <span className="min-w-0 flex-1 truncate">
                      {f.name}
                      {f.mine ? ` (${t('live.you')})` : ''}
                    </span>
                    <span className="flex shrink-0 items-center gap-1 tabular-nums">
                      {formatCount(f.taps)}
                      <Heart size={16} className="text-[#e11d48]" />
                    </span>
                  </li>
                ),
              )}
            </ol>
          ) : null}
          {d.fans.length === 0 ? (
            <p className="py-4 text-center text-sm text-sub">{t('live.fansNone')}</p>
          ) : null}
          {d.taps > 0 || d.points > 0 || rules.length > 0 ? (
            <div className="mt-2 mb-1 flex items-center gap-3.5 rounded-[22px] bg-stage p-3.5 text-white">
              {d.cap > 0 ? (
                <Ring size={62} part={d.today / d.cap} className="text-[#f2b100]">
                  <b dir="ltr" className="text-base text-white tabular-nums">
                    {formatCount(d.today)}/{formatCount(d.cap)}
                  </b>
                </Ring>
              ) : null}
              <div className="min-w-0 text-sm leading-relaxed font-bold">
                {d.points > 0 ? <p>{t('live.fansPoints', { n: formatCount(d.points) })}</p> : null}
                {d.taps > 0 ? <p>{t('live.fansMine', { taps: formatCount(d.taps) })}</p> : null}
                {d.cap > 0 ? (
                  <p className="sr-only">
                    {t('live.fansToday', { n: formatCount(d.today), cap: formatCount(d.cap) })}
                  </p>
                ) : null}
                {d.cap > 0
                  ? rules.map((r) => (
                      <p key={r} className="text-xs font-normal text-mint">
                        {r}
                      </p>
                    ))
                  : null}
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <p className="py-4 text-center text-sm text-sub">{t('common.loading')}</p>
      )}
    </Sheet>
  );
}
