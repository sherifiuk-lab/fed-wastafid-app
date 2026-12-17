import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  decidePayout,
  getAdminMonetize,
  saveMonetizeRules,
  type AdminMonetize,
  type MonetizeRules,
  type PayoutRequest,
} from '@/api/wallet';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { dateText, money } from '@/features/wallet/money';
import { formatCount } from '@/lib/format';

const KEY = ['admin', 'monetize'] as const;

type Field = {
  k: keyof Omit<MonetizeRules, 'enabled' | 'factor' | 'conversions'>;
  /** Shown in pounds, kept in piasters. */
  egp?: boolean;
};
const FIELDS: Field[] = [
  { k: 'block_points' },
  { k: 'block_piasters', egp: true },
  { k: 'min_points' },
  { k: 'min_hours' },
  { k: 'min_followers' },
  { k: 'wait_days' },
  { k: 'month_budget', egp: true },
  { k: 'cooldown_days' },
  { k: 'person_month_cap', egp: true },
  { k: 'max_hours' },
  { k: 'max_points' },
  { k: 'max_followers' },
];

function Signals({ r }: { r: PayoutRequest }) {
  const { t } = useTranslation();
  const flags = [
    r.joined_days < 30 && t('admin.monetize.flags.new', { n: formatCount(r.joined_days) }),
    r.capped_days >= 5 && t('admin.monetize.flags.capped', { n: formatCount(r.capped_days) }),
    r.same_name > 0 && t('admin.monetize.flags.shared', { n: formatCount(r.same_name) }),
    r.prev_account !== null &&
      r.prev_account !== r.account &&
      t('admin.monetize.flags.changed', { prev: r.prev_account }),
  ].filter(Boolean);
  const earned = Object.entries(r.earned)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([k, v]) => `${t(`points.reasons.${k}`, { defaultValue: k })} ${formatCount(v)}`)
    .join(' · ');
  return (
    <div className="mt-1 flex flex-col gap-1 text-xs text-sub">
      <span>
        {t('admin.monetize.facts', {
          h: formatCount(r.hours),
          d: formatCount(r.joined_days),
          p: formatCount(r.paid_before),
        })}
      </span>
      {earned ? <span>{earned}</span> : null}
      {flags.length ? (
        <span className="flex flex-wrap gap-1">
          {flags.map((f) => (
            <span
              key={String(f)}
              className="rounded-pill bg-gold-soft px-2 font-bold text-gold-ink"
            >
              ⚠️ {f}
            </span>
          ))}
        </span>
      ) : null}
    </div>
  );
}

/** «تحقيق الربح»: the rules, the month's money, and the withdrawal requests to pay or reject. */
export function MonetizeSection() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: getAdminMonetize });
  const [rules, setRules] = useState<MonetizeRules | null>(null);
  const [open, setOpen] = useState<PayoutRequest | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const d = q.data;

  const run = async (fn: () => Promise<AdminMonetize>, done: string) => {
    setBusy(true);
    try {
      queryClient.setQueryData(KEY, await fn());
      toast(done);
      return true;
    } catch (e) {
      toastError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (q.isPending)
    return <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>;
  if (!d) return <p className="py-8 text-center text-sm text-sub">{errorText(q.error)}</p>;
  const r = rules ?? d.rules;
  const pending = d.requests.filter((x) => x.status === 'pending');
  const used =
    d.rules.month_budget > 0
      ? Math.min(100, Math.round((d.month_converted / d.rules.month_budget) * 100))
      : 100;

  return (
    <div className="flex flex-col gap-4 ps-4 pe-4 py-4">
      <dl className="grid grid-cols-2 gap-2 text-center">
        {[
          {
            k: 'pending' as const,
            v: t('wallet.egp', { v: money(pending.reduce((a, x) => a + x.amount, 0)) }),
            sub: formatCount(pending.length),
          },
          {
            k: 'wallets' as const,
            v: t('wallet.egp', { v: money(d.wallets_total) }),
            sub: formatCount(d.members),
          },
          {
            k: 'converted' as const,
            v: t('wallet.egp', { v: money(d.month_converted) }),
            sub: `${formatCount(used)}٪`,
          },
          { k: 'paid' as const, v: t('wallet.egp', { v: money(d.month_paid) }), sub: '' },
        ].map((x) => (
          <div key={x.k} className="flex flex-col-reverse rounded-chip bg-chip px-2 py-3">
            <dt className="text-xs text-sub">{t(`admin.monetize.stats.${x.k}`, { n: x.sub })}</dt>
            <dd className="text-lg font-extrabold tabular-nums">{x.v}</dd>
          </div>
        ))}
      </dl>

      <section>
        <h3 className="text-base font-extrabold">
          {t('admin.monetize.requests', { n: formatCount(pending.length) })}
        </h3>
        {d.requests.length === 0 ? (
          <p className="py-6 text-center text-sm text-sub">{t('admin.monetize.none')}</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {d.requests.map((x) => (
              <li key={x.id} className="py-3">
                <button
                  type="button"
                  disabled={x.status !== 'pending'}
                  onClick={() => {
                    setNote('');
                    setOpen(x);
                  }}
                  className="flex w-full items-start gap-3 text-start"
                >
                  <span
                    aria-hidden
                    className="grid size-10 shrink-0 place-items-center rounded-full bg-chip text-lg"
                  >
                    {x.status === 'pending' ? '⏳' : x.status === 'paid' ? '✅' : '↩️'}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-bold">{x.full_name}</span>
                      <span className="shrink-0 font-extrabold tabular-nums">
                        {t('wallet.egp', { v: money(x.amount) })}
                      </span>
                    </span>
                    <span className="block text-xs text-sub">
                      {t(`wallet.methods.${x.method}`)} · <bdi dir="ltr">{x.account}</bdi> ·{' '}
                      {dateText(x.at)}
                    </span>
                    {x.status === 'pending' ? <Signals r={x} /> : null}
                    {x.note ? <span className="block text-xs text-sub">{x.note}</span> : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-sheet border border-line p-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-extrabold">{t('admin.monetize.switch')}</h3>
          <button
            type="button"
            role="switch"
            aria-checked={r.enabled}
            aria-label={t('admin.monetize.switch')}
            onClick={() => {
              setRules({ ...r, enabled: !r.enabled });
            }}
            className={cn(
              "relative h-7 w-12 shrink-0 rounded-full transition-colors after:absolute after:-inset-2 after:content-['']",
              r.enabled ? 'bg-brand' : 'bg-[#c9d1d5]',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'absolute top-1 size-5 rounded-full bg-white shadow transition-all',
                r.enabled ? 'start-1' : 'end-1',
              )}
            />
          </button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {FIELDS.map((f) => (
            <TextField
              key={f.k}
              label={t(`admin.monetize.fields.${f.k}`)}
              type="number"
              inputMode="numeric"
              min={0}
              value={String(f.egp ? r[f.k] / 100 : r[f.k])}
              onChange={(e) => {
                const n = Number(e.target.value);
                setRules({ ...r, [f.k]: f.egp ? Math.round(n * 100) : n });
              }}
            />
          ))}
        </div>
        <p className="mt-2 text-xs text-sub">
          {t('admin.monetize.preview', {
            p: formatCount(r.block_points),
            v: money(r.block_piasters),
          })}
        </p>
        <Button
          variant="primary"
          className="mt-3 w-full"
          disabled={busy || !rules}
          onClick={() => {
            void run(() => saveMonetizeRules(r), t('admin.monetize.saved')).then((ok) => {
              if (ok) setRules(null);
            });
          }}
        >
          {t('admin.monetize.save')}
        </Button>
      </section>

      <Sheet
        open={open !== null}
        onOpenChange={(o) => {
          if (!o) setOpen(null);
        }}
        title={open ? t('admin.monetize.payTitle', { v: money(open.amount) }) : ''}
        description={t('admin.monetize.payBody')}
      >
        {open ? (
          <div className="flex flex-col gap-3 pb-2">
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 rounded-chip bg-chip p-3 text-sm">
              <dt className="text-sub">{t('admin.monetize.to')}</dt>
              <dd className="font-bold">{open.full_name}</dd>
              {open.national_id ? (
                <>
                  <dt className="text-sub">{t('admin.monetize.nationalId')}</dt>
                  <dd dir="ltr" className="text-end font-bold tabular-nums">
                    {open.national_id}
                  </dd>
                </>
              ) : null}
              <dt className="text-sub">{t(`wallet.methods.${open.method}`)}</dt>
              <dd dir="ltr" className="text-end font-bold tabular-nums">
                {open.account}
              </dd>
              <dt className="text-sub">{t('admin.monetize.member')}</dt>
              <dd className="font-bold">
                {open.name} <bdi dir="ltr">{open.phone}</bdi>
              </dd>
            </dl>
            <p className="rounded-chip bg-gold-soft p-3 text-xs font-bold text-gold-ink">
              {t('admin.monetize.checkName')}
            </p>
            <Signals r={open} />
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => {
                void run(
                  () => decidePayout(open.id, true, note),
                  t('admin.monetize.paidDone'),
                ).then((ok) => {
                  if (ok) setOpen(null);
                });
              }}
            >
              {t('admin.monetize.markPaid')}
            </Button>
            <TextField
              label={t('admin.monetize.reason')}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
              }}
            />
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => {
                void run(
                  () => decidePayout(open.id, false, note),
                  t('admin.monetize.rejected'),
                ).then((ok) => {
                  if (ok) setOpen(null);
                });
              }}
            >
              {t('admin.monetize.reject')}
            </Button>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
