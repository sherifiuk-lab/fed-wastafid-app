import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getLiveFans, type LiveState } from '@/api/live';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { MemberFace } from '@/features/follows/MemberFace';
import { formatCompact, formatCount } from '@/lib/format';
import { useSession } from '@/state/session';

const MEDAL = ['🥇', '🥈', '🥉'];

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
        className="flex h-9 shrink-0 items-center gap-1 rounded-pill bg-black/60 px-2 text-xs font-bold tabular-nums hover:bg-black/80"
      >
        <span aria-hidden className="flex -space-x-2 rtl:space-x-reverse">
          {state.fans.map((f) => (
            <span key={f.id} className="rounded-full ring-2 ring-black">
              <MemberFace card={f} size={24} />
            </span>
          ))}
        </span>
        <span aria-hidden>❤️ {formatCompact(total)}</span>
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
      ].filter(Boolean)
    : [];
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('live.fans')}
      description={d && d.cap > 0 && rules.length > 0 ? rules.join(' · ') : undefined}
    >
      {d ? (
        <>
          {d.taps > 0 || d.points > 0 ? (
            <p className="mb-2 rounded-chip bg-gold-soft px-3 py-2 text-sm font-bold text-gold-ink">
              {t('live.fansMine', { taps: formatCount(d.taps) })}
              {d.points > 0 ? ` · ${t('live.fansPoints', { n: formatCount(d.points) })}` : ''}
              {d.cap > 0 ? (
                <span className="block text-xs">
                  {t('live.fansToday', { n: formatCount(d.today), cap: formatCount(d.cap) })}
                </span>
              ) : null}
            </p>
          ) : null}
          <ol className="flex flex-col pb-2">
            {d.fans.map((f, i) => (
              <li
                key={f.id}
                className={cn(
                  'flex min-h-12 items-center gap-2 rounded-chip px-2 py-1.5',
                  f.mine && 'bg-chip',
                )}
              >
                <span className="w-7 shrink-0 text-center font-extrabold tabular-nums">
                  {MEDAL[i] ?? i + 1}
                </span>
                <MemberFace card={f} size={36} />
                <span className="min-w-0 flex-1 truncate text-sm font-bold">
                  {f.name}
                  {f.mine ? ` (${t('live.you')})` : ''}
                </span>
                <span className="shrink-0 text-sm font-bold tabular-nums">
                  <span aria-hidden>❤️ </span>
                  {formatCount(f.taps)}
                </span>
              </li>
            ))}
          </ol>
          {d.fans.length === 0 ? (
            <p className="py-4 text-center text-sm text-sub">{t('live.fansNone')}</p>
          ) : null}
        </>
      ) : (
        <p className="py-4 text-center text-sm text-sub">{t('common.loading')}</p>
      )}
    </Sheet>
  );
}
