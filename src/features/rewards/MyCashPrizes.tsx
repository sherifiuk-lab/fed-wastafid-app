import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/components/ui/cn';
import { CASH_LOOK, useCashPrizes } from './cashPrizes';
import { PrizeSheet } from './PrizeSheet';

const DAY = 86_400_000;

/** Over «الجوايز»: what waits for the member, also after the draw's result is gone. */
export function MyCashPrizes({ now }: { now: number }) {
  const { t } = useTranslation();
  const q = useCashPrizes();
  const [open, setOpen] = useState<string | null>(null);
  const list = (q.data ?? []).filter(
    (p) => (p.status !== 'paid' && p.status !== 'rejected') || now - Date.parse(p.at) < 7 * DAY,
  );
  return (
    <>
      {list.length ? (
        <ul aria-label={t('rewards.cash.mine')} className="flex flex-col gap-2 ps-4 pe-4 pt-3">
          {list.map((p) => (
            <li key={p.round_id}>
              <button
                type="button"
                onClick={() => {
                  setOpen(p.round_id);
                }}
                className={cn(
                  'flex min-h-14 w-full items-center gap-3 rounded-2xl border bg-chip px-3 py-2 text-start',
                  CASH_LOOK[p.status].border,
                )}
              >
                <span aria-hidden className="text-xl">
                  {CASH_LOOK[p.status].icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{p.title}</span>
                  <span className="block text-sm text-sub">
                    {t(`rewards.cash.status.${p.status}`)}
                  </span>
                </span>
                <span aria-hidden>‹</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <PrizeSheet
        roundId={open}
        onClose={() => {
          setOpen(null);
        }}
      />
    </>
  );
}
