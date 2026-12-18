import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getPointsLedger, LEDGER_PAGE, type LedgerItem } from '@/api/points';
import { Button } from '@/components/ui/Button';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { dayLabel, REASON_COLOR, reasonKey } from './reasons';
import { EarnPointsCard } from './SourcesUi';

/** Counts up to the balance once, so the page feels alive (instant with reduced motion). */
function useCountUp(target: number) {
  const [value, setValue] = useState(target);
  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = still || target <= 0 ? 1 : Math.min(1, (now - start) / 800);
      setValue(Math.round(target * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
    };
  }, [target]);
  return value;
}

function Delta({ value }: { value: number }) {
  return (
    <span
      dir="ltr"
      className={`shrink-0 text-base font-extrabold tabular-nums ${value > 0 ? 'text-ok' : 'text-danger'}`}
    >
      {value > 0 ? `+${formatCount(value)}` : `−${formatCount(-value)}`}
    </span>
  );
}

/** «نقاطي»: opened from the points pill in the header. */
export function PointsPage() {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone);
  const q = useInfiniteQuery({
    queryKey: ['points-ledger', phone ?? ''],
    queryFn: ({ pageParam }) => getPointsLedger(phone ?? '', pageParam),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) =>
      last.items.length === LEDGER_PAGE ? last.items[last.items.length - 1]?.id : undefined,
    enabled: Boolean(phone),
  });
  const first = q.data?.pages[0];
  const balance = useCountUp(first?.balance ?? 0);

  if (!phone) return <p className="py-10 text-center text-sm text-sub">{t('points.signIn')}</p>;
  if (q.isPending)
    return <p className="py-10 text-center text-sm text-sub">{t('common.loading')}</p>;
  if (!first)
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        <p className="text-sm text-sub">{t('errors.generic')}</p>
        <Button
          onClick={() => {
            void q.refetch();
          }}
        >
          {t('common.retry')}
        </Button>
      </div>
    );

  const items = (q.data?.pages ?? []).flatMap((p) => p.items);
  const now = new Date();
  const groups: { label: string; rows: LedgerItem[] }[] = [];
  for (const it of items) {
    const label = dayLabel(it.at, now, {
      today: t('points.today'),
      yesterday: t('points.yesterday'),
    });
    const g = groups[groups.length - 1];
    if (g?.label === label) g.rows.push(it);
    else groups.push({ label, rows: [it] });
  }
  const peak = Math.max(1, ...first.by_reason.map((r) => r.points));

  return (
    <div className="flex flex-col gap-4 ps-4 pe-4 py-4">
      <section className="relative overflow-hidden rounded-sheet bg-gradient-to-bl from-brand to-brand-dark p-5 text-white">
        <span
          aria-hidden
          className="absolute -top-10 -start-10 size-40 rounded-full bg-gold opacity-20"
        />
        <span
          aria-hidden
          className="absolute -bottom-12 end-6 size-28 rounded-full bg-gold opacity-10"
        />
        <h2 className="relative text-sm font-semibold opacity-90">{t('points.title')}</h2>
        <p className="relative mt-1 flex items-center gap-2">
          <span
            aria-hidden
            className="grid size-10 place-items-center rounded-full bg-gold text-lg text-gold-ink"
          >
            ★
          </span>
          <span className="text-4xl font-extrabold tabular-nums">{formatCount(balance)}</span>
          <span className="sr-only">{t('app.points', { count: first.balance })}</span>
        </p>
        <div className="relative mt-4 grid grid-cols-2 gap-2">
          <div className="rounded-chip bg-white/15 p-3">
            <p dir="ltr" className="text-end text-xl font-extrabold tabular-nums">
              +{formatCount(first.month_in)}
            </p>
            <p className="text-xs">{t('points.monthIn')}</p>
          </div>
          <div className="rounded-chip bg-white/15 p-3">
            <p dir="ltr" className="text-end text-xl font-extrabold tabular-nums">
              −{formatCount(first.month_out)}
            </p>
            <p className="text-xs">{t('points.monthOut')}</p>
          </div>
        </div>
      </section>

      <EarnPointsCard />

      {first.by_reason.length > 0 ? (
        <section className="rounded-chip bg-chip p-4">
          <h3 className="text-sm font-bold">{t('points.sourcesTitle')}</h3>
          <ul className="mt-3 flex flex-col gap-2.5">
            {first.by_reason.map((r) => (
              <li key={r.reason} className="flex items-center gap-2 text-sm">
                <span className="w-32 shrink-0 truncate">
                  {t(`points.reasons.${reasonKey(r.reason)}`)}
                </span>
                <span
                  className="flex h-2.5 flex-1 overflow-hidden rounded-pill bg-line"
                  aria-hidden
                >
                  <span
                    className="h-full rounded-pill"
                    style={{
                      width: `${String(Math.round((r.points / peak) * 100))}%`,
                      background: REASON_COLOR[reasonKey(r.reason)],
                    }}
                  />
                </span>
                <span className="w-10 shrink-0 text-end font-bold tabular-nums">
                  {formatCount(r.points)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h3 className="mb-2 text-base font-bold">{t('points.historyTitle')}</h3>
        {groups.length === 0 ? (
          <p className="rounded-chip bg-chip p-4 text-sm text-sub">{t('points.empty')}</p>
        ) : (
          <div className="flex flex-col gap-3">
            {groups.map((g) => (
              <div key={g.label}>
                <h4 className="mb-1.5 text-xs font-bold text-sub">{g.label}</h4>
                <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-chip bg-chip">
                  {g.rows.map((it) => (
                    <li key={it.id} className="flex items-center gap-3 px-3 py-2.5">
                      <span
                        aria-hidden
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ background: REASON_COLOR[reasonKey(it.reason)] }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">
                          {t(`points.reasons.${reasonKey(it.reason)}`)}
                        </span>
                        <span className="block text-xs text-sub tabular-nums">
                          {new Date(it.at).toLocaleTimeString('ar-EG', {
                            timeZone: 'Africa/Cairo',
                            hour: 'numeric',
                            minute: '2-digit',
                          })}{' '}
                          · {t('points.after', { count: formatCount(it.balance) })}
                        </span>
                      </span>
                      <Delta value={it.delta} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
        {q.hasNextPage ? (
          <Button
            block
            className="mt-3"
            disabled={q.isFetchingNextPage}
            onClick={() => {
              void q.fetchNextPage();
            }}
          >
            {q.isFetchingNextPage ? t('common.loading') : t('points.more')}
          </Button>
        ) : first.opening ? (
          <p className="mt-3 rounded-chip bg-gold-soft p-3 text-center text-sm text-gold-ink">
            {t('points.opening', { count: formatCount(first.opening.balance) })}
          </p>
        ) : null}
      </section>
    </div>
  );
}
