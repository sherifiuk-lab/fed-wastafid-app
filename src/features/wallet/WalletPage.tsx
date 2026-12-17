import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { convertPoints } from '@/api/wallet';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { cn } from '@/components/ui/cn';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { queryKeys } from '@/features/account/queries';
import { Clock, Meter } from '@/features/levels/LevelBits';
import { useLiveSeconds } from '@/features/levels/tracker';
import { formatCount } from '@/lib/format';
import { legalUrl } from '@/lib/legal';
import { useSession } from '@/state/session';
import { dateText, money } from './money';
import { useWallet, walletKey } from './queries';
import { WithdrawSheet } from './WithdrawSheet';

/** «تحقيق الربح»: qualify, turn points into money in the wallet, and withdraw it. */
export function WalletPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone);
  const q = useWallet();
  const extra = useLiveSeconds();
  const [confirm, setConfirm] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!phone) return <p className="py-10 text-center text-sm text-sub">{t('member.signIn')}</p>;
  if (q.isPending)
    return <p className="py-10 text-center text-sm text-sub">{t('common.loading')}</p>;
  const w = q.data;
  if (!w) return <p className="py-10 text-center text-sm text-sub">{errorText(q.error)}</p>;
  const r = w.rules;
  // The 30 days in seconds plus what this device counted since: ticks without asking the server.
  const seconds = (w.seconds ?? w.hours * 3600) + extra.level;
  const convertPts = w.blocks * r.block_points;
  const convertMoney = w.blocks * r.block_piasters;
  const canConvert = r.enabled && w.eligible && w.blocks > 0;
  const canWithdraw = r.enabled && w.available >= 100 && w.pending === 0;

  const convert = async () => {
    setBusy(true);
    try {
      queryClient.setQueryData(walletKey(phone), await convertPoints(phone));
      void queryClient.invalidateQueries({ queryKey: queryKeys.points(phone) });
      toast(t('wallet.convert.done'));
      setConfirm(false);
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col bg-canvas pb-6">
      <header className="flex items-center gap-2 bg-surface px-2 py-2">
        <button
          type="button"
          aria-label={t('member.back')}
          onClick={() => void navigate(-1)}
          className="grid size-10 place-items-center rounded-full text-2xl hover:bg-chip"
        >
          ›
        </button>
        <h1 className="text-lg font-extrabold">{t('wallet.title')}</h1>
      </header>

      <section className="bg-gradient-to-b from-[#1f2a2e] to-ink px-4 pt-6 pb-8 text-white">
        <p className="text-sm opacity-80">{t('wallet.balance')}</p>
        <p className="mt-1 text-4xl font-extrabold tabular-nums">
          {money(w.balance)} <span className="text-xl">{t('wallet.currency')}</span>
        </p>
        <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
          {[
            { k: 'available' as const, v: w.available, c: 'text-gold' },
            { k: 'locked' as const, v: w.locked.reduce((a, x) => a + x.amount, 0), c: '' },
            { k: 'pending' as const, v: w.pending, c: '' },
          ].map((x) => (
            <div key={x.k} className="flex flex-col-reverse rounded-chip bg-white/10 py-2.5">
              <dt className="text-[11px] opacity-80">{t(`wallet.parts.${x.k}`)}</dt>
              <dd className={cn('text-lg font-extrabold tabular-nums', x.c)}>{money(x.v)}</dd>
            </div>
          ))}
        </dl>
        <button
          type="button"
          disabled={!canWithdraw}
          onClick={() => {
            setWithdrawing(true);
          }}
          className="mt-4 h-12 w-full rounded-pill bg-gold text-base font-extrabold text-ink disabled:opacity-40"
        >
          {w.pending > 0 ? t('wallet.withdraw.waiting') : t('wallet.withdraw.button')}
        </button>
      </section>

      {!r.enabled ? (
        <p className="mx-3 mt-3 rounded-chip bg-gold-soft p-3 text-sm font-bold text-gold-ink">
          {t('wallet.soon')}
        </p>
      ) : null}

      <section className="mx-3 mt-3 rounded-sheet bg-surface p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold">{t('wallet.req.title')}</h2>
          <span
            className={cn(
              'rounded-pill px-2.5 py-0.5 text-xs font-extrabold',
              w.eligible ? 'bg-brand text-white' : 'bg-chip text-sub',
            )}
          >
            {w.eligible ? t('wallet.eligible') : t('wallet.notYet')}
          </span>
        </div>
        <div className="mt-3 flex flex-col gap-3">
          <Meter
            label={t('wallet.req.pointsLong')}
            value={w.points}
            goal={r.min_points}
            tone="gold"
            text={t('wallet.of', { v: formatCount(w.points), goal: formatCount(r.min_points) })}
          />
          <Meter
            label={t('wallet.req.hoursLong')}
            value={seconds / 3600}
            goal={r.min_hours}
            text={
              <>
                <Clock seconds={seconds} ticking={extra.counting} />{' '}
                {t('wallet.ofGoalHours', { goal: formatCount(r.min_hours) })}
              </>
            }
          />
          <Meter
            label={t('wallet.req.followers')}
            value={w.followers}
            goal={r.min_followers}
            tone="read"
            text={t('wallet.of', {
              v: formatCount(w.followers),
              goal: formatCount(r.min_followers),
            })}
          />
        </div>
        {(r.factor ?? 1) > 1 ? (
          <p className="mt-3 text-xs font-bold text-gold-ink">
            {t('wallet.req.doubled', {
              n: formatCount(r.conversions ?? 0),
              x: formatCount(r.factor ?? 1),
            })}
          </p>
        ) : null}
        <p className="mt-3 text-xs text-sub">{t('wallet.req.hint')}</p>
      </section>

      <section className="mx-3 mt-3 rounded-sheet bg-surface p-4 shadow-sm">
        <h2 className="text-base font-extrabold">{t('wallet.convert.title')}</h2>
        <p className="mt-2 rounded-chip bg-chip px-3 py-2 text-xs">
          <span className="font-extrabold">🛡️ {t('wallet.fair.title')}</span>{' '}
          {t('wallet.fair.body', { v: money(r.person_month_cap) })}
        </p>
        <p className="mt-1 text-sm text-sub">
          {t('wallet.convert.rate', {
            p: formatCount(r.block_points),
            v: money(r.block_piasters),
          })}
        </p>
        <div className="mt-3 flex items-center justify-between gap-3 rounded-chip bg-chip p-3">
          <span className="text-sm">
            <span className="block text-xs text-sub">{t('wallet.convert.now')}</span>
            <span className="font-extrabold tabular-nums">
              {t('wallet.convert.preview', {
                p: formatCount(convertPts),
                v: money(convertMoney),
              })}
            </span>
          </span>
          <button
            type="button"
            disabled={!canConvert || busy}
            onClick={() => {
              setConfirm(true);
            }}
            className="h-11 shrink-0 rounded-pill bg-brand px-5 font-extrabold text-white disabled:opacity-40"
          >
            {t('wallet.convert.button')}
          </button>
        </div>
        {r.enabled && w.next_convert_at ? (
          <p className="mt-2 text-xs font-bold text-gold-ink">
            {t('wallet.convert.cooldown', { date: dateText(w.next_convert_at) })}
          </p>
        ) : null}
        {r.enabled && w.limit ? (
          <p className="mt-2 text-xs font-bold text-gold-ink">
            {t(`wallet.fair.limit.${w.limit}`, { v: money(r.person_month_cap) })}
          </p>
        ) : null}
        {r.enabled && w.budget_left < r.block_piasters ? (
          <p className="mt-2 text-xs font-bold text-gold-ink">{t('wallet.convert.budget')}</p>
        ) : null}
        {w.locked.length > 0 ? (
          <>
            <h3 className="mt-4 text-sm font-bold">{t('wallet.lockedTitle')}</h3>
            <ul className="mt-1 divide-y divide-line text-sm">
              {w.locked.map((x) => (
                <li key={x.at} className="flex justify-between py-2">
                  <span>{t('wallet.unlockOn', { date: dateText(x.at) })}</span>
                  <span className="font-bold tabular-nums">
                    {t('wallet.egp', { v: money(x.amount) })}
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>

      <section className="mx-3 mt-3 rounded-sheet bg-surface p-4 shadow-sm">
        <h2 className="text-base font-extrabold">{t('wallet.history')}</h2>
        {w.history.length === 0 ? (
          <p className="py-4 text-center text-sm text-sub">{t('wallet.noHistory')}</p>
        ) : (
          <ul className="mt-1 divide-y divide-line">
            {w.history.map((h) => (
              <li key={`${h.kind}-${h.at}`} className="flex items-center gap-3 py-2.5">
                <span
                  aria-hidden
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-chip text-lg"
                >
                  {h.kind === 'convert'
                    ? '🔄'
                    : h.status === 'paid'
                      ? '✅'
                      : h.status === 'pending'
                        ? '⏳'
                        : '↩️'}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">
                    {h.kind === 'convert'
                      ? t('wallet.h.convert', { p: formatCount(h.points) })
                      : t(`wallet.h.${h.status}`, { m: t(`wallet.methods.${h.method}`) })}
                  </span>
                  <span className="block truncate text-xs text-sub">
                    {dateText(h.at)}
                    {h.kind === 'payout' && h.note ? ` · ${h.note}` : ''}
                  </span>
                </span>
                <span
                  className={cn(
                    'shrink-0 font-extrabold tabular-nums',
                    h.kind === 'convert' ? 'text-brand' : 'text-ink',
                  )}
                  dir="ltr"
                >
                  {h.kind === 'convert' ? '+' : '−'}
                  {money(h.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="mx-3 mt-3 rounded-sheet bg-surface p-4 shadow-sm">
        <summary className="cursor-pointer text-base font-extrabold">
          {t('wallet.rules.title')}
        </summary>
        <ul className="mt-2 list-disc space-y-1.5 ps-5 text-sm text-sub">
          <li>{t('wallet.rules.points')}</li>
          <li>{t('wallet.rules.keep', { h: formatCount(r.min_hours) })}</li>
          <li>{t('wallet.rules.wait', { d: formatCount(r.wait_days) })}</li>
          <li>{t('wallet.rules.cooldown', { d: formatCount(r.cooldown_days) })}</li>
          <li>{t('wallet.rules.double', { h: formatCount(r.max_hours) })}</li>
          <li>{t('wallet.rules.fair', { v: money(r.person_month_cap) })}</li>
          <li>{t('wallet.rules.id')}</li>
          <li>{t('wallet.rules.review')}</li>
          <li>{t('wallet.rules.budget')}</li>
          <li>{t('wallet.rules.fraud')}</li>
        </ul>
        <a
          href={legalUrl('terms')}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-block text-sm font-bold text-brand underline"
        >
          {t('wallet.rules.terms')}
        </a>
      </details>

      <ConfirmSheet
        open={confirm}
        title={t('wallet.convert.confirmTitle', { v: money(convertMoney) })}
        body={t('wallet.convert.confirmBody', {
          p: formatCount(convertPts),
          d: formatCount(r.wait_days),
        })}
        confirmLabel={t('wallet.convert.button')}
        busy={busy}
        onConfirm={() => void convert()}
        onClose={() => {
          setConfirm(false);
        }}
      />
      {withdrawing ? (
        <WithdrawSheet
          wallet={w}
          open
          onClose={() => {
            setWithdrawing(false);
          }}
        />
      ) : null}
    </div>
  );
}
