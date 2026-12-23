import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { cn } from '@/components/ui/cn';
import { useErrorText } from '@/features/account/useErrorText';
import { useSession } from '@/state/session';
import { money } from './money';
import { useBudgetBoard, useWallet } from './queries';
import { WalletConditions } from './WalletConditions';

/** «ديسمبر» from «2026-12-01», a month or more after it. */
const monthName = (first: string, add = 0) => {
  const [y = 2026, m = 1] = first.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + add, 15)).toLocaleDateString('ar-EG', {
    timeZone: 'UTC',
    month: 'long',
  });
};

const pct = (part: number, all: number) => (all > 0 ? Math.round((part * 100) / all) : 0);

function Card({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('mx-3 mt-3 rounded-sheet bg-surface p-4 shadow-sm', className)}>
      <h2 className="mb-3 text-[15.5px] font-extrabold">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line py-2.5 text-sm first-of-type:border-t-0 first-of-type:pt-0">
      <span>{label}</span>
      <span className="shrink-0 tabular-nums">{children}</span>
    </div>
  );
}

const STEPS = [
  { k: 'daily', icon: '📅', bg: 'bg-read-soft' },
  { k: 'cap', icon: '👤', bg: 'bg-gold-soft' },
  { k: 'grow', icon: '📈', bg: 'bg-chip' },
  { k: 'review', icon: '🛡️', bg: 'bg-love-soft' },
] as const;

/**
 * «الميزانية»: this month's money for turning points into cash, open to every member: how much,
 * where it went (paid, held for its owners, left), how close this member is to earning, today's share and what rolls over.
 */
export function BudgetPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone);
  const q = useBudgetBoard();
  const wallet = useWallet().data;
  if (!phone) return <p className="py-10 text-center text-sm text-sub">{t('member.signIn')}</p>;
  if (q.isPending)
    return <p className="py-10 text-center text-sm text-sub">{t('common.loading')}</p>;
  const b = q.data;
  if (!b) return <p className="py-10 text-center text-sm text-sub">{errorText(q.error)}</p>;

  const cur = t('budget.currency');
  const month = monthName(b.month);
  const held = b.pending + b.wallet;
  const parts = {
    paid: pct(b.paid, b.budget),
    held: pct(held, b.budget),
    left: Math.max(0, 100 - pct(b.paid, b.budget) - pct(held, b.budget)),
  };
  const lastDay = b.day >= b.days;

  return (
    <div className="flex min-h-dvh flex-col bg-canvas pb-8">
      <header className="flex items-center gap-2 bg-surface px-2 py-2">
        <button
          type="button"
          aria-label={t('member.back')}
          onClick={() => void navigate(-1)}
          className="grid size-10 place-items-center rounded-full text-2xl hover:bg-chip"
        >
          ›
        </button>
        <h1 className="text-lg font-extrabold">💰 {t('budget.title', { month })}</h1>
      </header>

      {!b.enabled ? (
        <p className="mx-3 mt-3 rounded-chip bg-gold-soft p-3 text-sm font-bold text-gold-ink">
          {t('budget.soon')}
        </p>
      ) : null}

      <section className="mx-3 mt-3 rounded-sheet bg-gradient-to-br from-[#00a884] via-[#008069] to-[#075e54] px-4 pt-[18px] pb-4 text-white">
        <p className="text-[13.5px] opacity-90">{t('budget.hero.label')}</p>
        <p className="mt-0.5 text-[40px] leading-tight font-black tabular-nums">
          {money(b.budget)} <span className="text-xl">{cur}</span>
        </p>
        {b.carried_in > 0 ? (
          <p className="mt-1 mb-3 inline-flex flex-wrap items-center gap-1.5 rounded-pill bg-white/15 px-2.5 py-1 text-[12.5px] tabular-nums">
            {t('budget.hero.base', { m: money(b.base) })}
            <b>
              {t('budget.hero.carried', { m: money(b.carried_in), month: monthName(b.month, -1) })}
            </b>
          </p>
        ) : (
          <div className="mb-3" />
        )}
        <div
          role="img"
          aria-label={t('budget.hero.barLabel', parts)}
          className="flex h-3.5 gap-0.5 overflow-hidden rounded-pill bg-white/25"
        >
          <span className="bg-white" style={{ width: `${String(parts.paid)}%` }} />
          <span className="bg-gold" style={{ width: `${String(parts.held)}%` }} />
        </div>
        <div
          aria-hidden
          className="mt-2 flex justify-between text-[12.5px] tabular-nums opacity-95"
        >
          <span>{t('budget.hero.paid', { n: parts.paid })}</span>
          <span>{t('budget.hero.held', { n: parts.held })}</span>
          <span>{t('budget.hero.left', { n: parts.left })}</span>
        </div>
      </section>

      <dl className="mx-3 mt-2.5 grid grid-cols-3 gap-2">
        {[
          {
            k: 'paid' as const,
            v: b.paid,
            dot: 'bg-brand',
            c: 'text-ok',
            sub: t('budget.tiles.paidSub', { count: b.paid_members }),
          },
          {
            k: 'held' as const,
            v: held,
            dot: 'bg-gold',
            c: 'text-gold-ink',
            sub: t('budget.tiles.heldSub'),
          },
          { k: 'left' as const, v: b.left, dot: 'bg-line', c: '', sub: t('budget.tiles.leftSub') },
        ].map((x) => (
          <div key={x.k} className="flex flex-col rounded-sheet bg-surface px-2.5 py-3 shadow-sm">
            <dt className="order-1 flex items-center gap-1.5 text-[11.5px] text-sub">
              <i aria-hidden className={cn('size-2.5 rounded-[3px]', x.dot)} />
              {t(`budget.tiles.${x.k}`)}
            </dt>
            <dd className={cn('order-2 mt-1 text-[19px] font-black tabular-nums', x.c)}>
              {money(x.v)} {cur}
            </dd>
            <dd className="order-3 text-[11.5px] text-sub">{x.sub}</dd>
          </div>
        ))}
      </dl>

      {wallet ? <WalletConditions wallet={wallet} /> : null}

      <Card title={t('budget.held.title', { m: money(held) })}>
        <Row label={t('budget.held.requests')}>
          <b>
            {money(b.pending)} {cur}
          </b>{' '}
          <span className="text-sub">
            · {t('budget.held.requestsCount', { count: b.pending_members })}
          </span>
        </Row>
        <Row label={t('budget.held.wallets')}>
          <b>
            {money(b.wallet)} {cur}
          </b>{' '}
          <span className="text-sub">
            · {t('budget.held.walletsCount', { count: b.wallet_members })}
          </span>
        </Row>
        <p className="mt-1.5 text-[13px] leading-relaxed text-sub">{t('budget.held.note')}</p>
      </Card>

      <Card title={t('budget.today.title', { day: b.day, days: b.days })}>
        <Row label={t('budget.today.share')}>
          <b>
            {money(b.today_share)} {cur}
          </b>{' '}
          <span className="text-sub">
            {t('budget.today.shareOf', { budget: money(b.budget), days: b.days })}
          </span>
        </Row>
        <Row label={t('budget.today.fromYesterday')}>
          <b className="text-read">
            + {money(b.from_yesterday)} {cur}
          </b>
        </Row>
        <p className="mt-2 flex justify-between rounded-xl bg-read-soft px-3 py-2.5 text-[14.5px] font-extrabold text-read tabular-nums">
          <span>{t('budget.today.available')}</span>
          <span>
            {money(b.today_left)} {cur}
          </span>
        </p>
        <p className="mt-2.5 flex items-start gap-2 text-[13px] leading-relaxed text-sub">
          <span aria-hidden className="text-lg leading-none">
            ⏭️
          </span>
          <span>
            {lastDay
              ? t('budget.today.rollMonth', { done: money(b.converted_today) })
              : t('budget.today.roll', {
                  done: money(b.converted_today),
                  left: money(b.today_left),
                })}
          </span>
        </p>
      </Card>

      <Card title={t('budget.next.title')}>
        <div className="flex items-center gap-2.5 tabular-nums">
          <div className="flex-1 rounded-sheet bg-canvas p-2.5 text-center">
            <p className="text-[13px] text-sub">
              {t('budget.next.base', { month: monthName(b.month, 1) })}
            </p>
            <b className="text-[17px]">
              {money(b.next_base)} {cur}
            </b>
          </div>
          <b aria-hidden className="text-xl text-sub">
            +
          </b>
          <div className="flex-1 rounded-sheet bg-gold-soft p-2.5 text-center text-gold-ink">
            <p className="text-[13px]">{t('budget.next.carried', { month })}</p>
            <b className="text-[17px]">{t('budget.next.upTo', { m: money(b.left) })}</b>
          </div>
        </div>
        <p className="mt-2.5 text-[13px] leading-relaxed text-sub">
          {t('budget.next.note', { month, next: monthName(b.month, 1) })}
        </p>
      </Card>

      <Card title={t('budget.fair.title')}>
        <ol>
          {STEPS.map((s) => (
            <li
              key={s.k}
              className="flex gap-3 border-t border-line py-3 first:border-t-0 first:pt-0 last:pb-0"
            >
              <span
                aria-hidden
                className={cn(
                  'grid size-[38px] flex-none place-items-center rounded-xl text-[19px]',
                  s.bg,
                )}
              >
                {s.icon}
              </span>
              <div>
                <h3 className="mb-0.5 text-[14.5px] font-extrabold">{t(`budget.fair.${s.k}`)}</h3>
                <p className="text-[13px] leading-relaxed text-sub">
                  {t(`budget.fair.${s.k}Text`)}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </Card>

      <Card title={t('budget.recent.title')}>
        {b.recent.length === 0 ? (
          <p className="text-sm text-sub">{t('budget.recent.empty')}</p>
        ) : (
          <ul>
            {b.recent.map((r, i) => (
              <li
                key={`${r.at}-${String(i)}`}
                className="flex items-center justify-between gap-3 border-t border-line py-2.5 text-sm first:border-t-0 first:pt-0 last:pb-0"
              >
                <span className="min-w-0 truncate">
                  {r.name} · {t(`wallet.methods.${r.method}`)}
                </span>
                <span className="flex shrink-0 items-center gap-1.5 tabular-nums">
                  <b>
                    {money(r.amount)} {cur}
                  </b>
                  <span
                    className={cn(
                      'rounded-pill px-2 py-0.5 text-xs font-extrabold',
                      r.status === 'paid' ? 'bg-read-soft text-read' : 'bg-gold-soft text-gold-ink',
                    )}
                  >
                    {t(`budget.recent.${r.status}`)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <OurMessage />
    </div>
  );
}

const BEFORE = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'] as const;
const SHARES = ['s1', 's2', 's3'] as const;
const AFTER = ['p8', 'p9', 'p10', 'p11', 'p12'] as const;

/** «رسالتنا»: why «فيد واستفيد» exists and how its profits are shared, in the owner's words. */
function OurMessage() {
  const { t } = useTranslation();
  return (
    <section
      aria-labelledby="fw-our-message"
      className="mx-3 mt-3 rounded-sheet bg-surface p-5 shadow-sm ring-1 ring-[#f2b100]/40"
    >
      <h2 id="fw-our-message" className="mb-3 text-[17px] font-extrabold text-ok">
        {t('budget.message.title')}
      </h2>
      <div className="flex flex-col gap-3 text-[14.5px] leading-[1.9]">
        {BEFORE.map((k) => (
          <p key={k}>{t(`budget.message.${k}`)}</p>
        ))}
        <ol className="flex flex-col gap-2.5">
          {SHARES.map((k, i) => (
            <li key={k} className="flex gap-3 rounded-xl bg-read-soft px-3 py-2.5">
              <span
                aria-hidden
                className="grid size-7 flex-none place-items-center rounded-full bg-brand text-sm font-extrabold text-white tabular-nums"
              >
                {i + 1}
              </span>
              <p>
                <b className="text-ok">{t(`budget.message.${k}`)}</b> {t(`budget.message.${k}Text`)}
              </p>
            </li>
          ))}
        </ol>
        {AFTER.map((k) => (
          <p key={k}>{t(`budget.message.${k}`)}</p>
        ))}
        <p className="mt-1 rounded-xl bg-gold-soft px-4 py-3 text-center text-[15px] font-extrabold text-gold-ink">
          {t('budget.message.motto')}
        </p>
      </div>
    </section>
  );
}
