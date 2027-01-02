import { Clipboard } from '@capacitor/clipboard';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adminPrizeAction, getAdminPrizes, type AdminPrize, type PrizeAction } from '@/api/prizes';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { formatDateTime } from '@/features/rewards/format';
import { dateText } from '@/features/wallet/money';
import { formatCount } from '@/lib/format';
import { isReady, needsCheck, PRIZES_KEY } from './adminPrizes';
import { useAdminMutation } from './useAdminMutation';

const WEIGHT = { 1: '1', 2: '2', 3: '3' } as const;

function Why({ kind, weight }: { kind: string; weight: number }) {
  const { t } = useTranslation();
  return (
    <li className="flex items-center gap-2 rounded-chip bg-chip px-3 py-2 text-sm">
      <span
        className={cn(
          'shrink-0 rounded-pill px-2 text-xs font-bold',
          weight >= 3
            ? 'bg-[#cc0000] text-white'
            : weight === 2
              ? 'bg-gold-soft text-gold-ink'
              : 'bg-surface text-sub',
        )}
      >
        {t(`admin.prizes.weight.${WEIGHT[weight >= 3 ? 3 : weight === 2 ? 2 : 1]}`)}
      </span>
      {t(`admin.prizes.kinds.${kind}`, { defaultValue: kind })}
    </li>
  );
}

function AccountCard({
  title,
  a,
}: {
  title: string;
  a: {
    name: string;
    phone: string;
    governorate?: string | null | undefined;
    registered_at: string | null;
  };
}) {
  const { t } = useTranslation();
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-chip p-3 text-sm">
      <p className="text-xs text-sub">{title}</p>
      <p className="truncate font-bold">{a.name}</p>
      <p>
        <bdi dir="ltr" className="tabular-nums">
          {a.phone}
        </bdi>
      </p>
      <p className="text-xs text-sub">
        {a.governorate || '—'}
        {a.registered_at
          ? ` • ${t('admin.prizes.since', { date: dateText(a.registered_at) })}`
          : ''}
      </p>
    </div>
  );
}

function Review({
  p,
  busy,
  act,
  onReject,
}: {
  p: AdminPrize;
  busy: boolean;
  act: (action: PrizeAction) => void;
  onReject: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-3 pb-2">
      {p.links.length ? null : (
        <>
          <AccountCard title={t('admin.prizes.winner')} a={p} />
          <p className="text-sm text-sub">{t('admin.prizes.noLinks')}</p>
        </>
      )}
      {p.links.map((l) => (
        <section key={l.phone} aria-label={l.name} className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <AccountCard title={t('admin.prizes.winner')} a={p} />
            <AccountCard title={t('admin.prizes.linked')} a={l} />
          </div>
          <h3 className="text-sm font-bold">{t('admin.prizes.why')}</h3>
          <ul className="flex flex-col gap-1.5">
            {l.why.map((w) => (
              <Why key={w.kind} {...w} />
            ))}
          </ul>
        </section>
      ))}
      {p.full_name && p.method ? (
        <p className="rounded-2xl border border-dashed border-line p-3 text-sm">
          {t('admin.prizes.compare')} <b>{p.full_name}</b>
          <br />
          {t(`wallet.methods.${p.method}`)}{' '}
          <bdi dir="ltr" className="font-bold">
            {p.account}
          </bdi>
        </p>
      ) : null}
      {p.status === 'review' ||
      p.status === 'rejected' ||
      (p.status === 'ready' && needsCheck(p)) ? (
        <Button
          variant="primary"
          size="lg"
          block
          disabled={busy}
          onClick={() => {
            act('approve');
          }}
        >
          {t('admin.prizes.approve')}
        </Button>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <a
          href={`tel:${p.phone}`}
          className="inline-flex h-11 flex-1 items-center justify-center rounded-pill bg-chip px-4 text-sm font-semibold whitespace-nowrap"
        >
          {t('admin.prizes.call')}
        </a>
        {p.status === 'review' || p.status === 'ready' ? (
          <Button
            size="lg"
            className="flex-1"
            disabled={busy}
            onClick={() => {
              act('again');
            }}
          >
            {t('admin.prizes.again')}
          </Button>
        ) : null}
        {p.status !== 'rejected' && p.status !== 'paid' ? (
          <Button variant="danger" size="lg" className="flex-1" disabled={busy} onClick={onReject}>
            {t('admin.prizes.reject')}
          </Button>
        ) : null}
      </div>
      <p className="text-xs text-sub">{t('admin.prizes.noAuto')}</p>
    </div>
  );
}

type Filter = 'check' | 'ready' | 'all';
const id = (p: AdminPrize) => `${p.round_id}|${p.phone}`;

/** «استلام الجوايز»: winners of prizes paid as money, who is ready, and who needs a look first. */
export function PrizesSection() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: PRIZES_KEY, queryFn: getAdminPrizes, refetchInterval: 60_000 });
  const [picked, setPicked] = useState<Filter | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ p: AdminPrize; action: 'paid' | 'reject' | 'replace' } | null>(
    null,
  );
  const [reason, setReason] = useState('');
  const run = useAdminMutation(
    (v: { p: AdminPrize; action: PrizeAction; reason?: string }) =>
      adminPrizeAction(v.p, v.action, v.reason),
    (v) => t(`admin.prizes.done.${v.action}`),
  );

  if (q.isPending)
    return <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>;
  const all = q.data ?? [];
  const lists: Record<Filter, AdminPrize[]> = {
    check: all.filter(needsCheck),
    ready: all.filter(isReady),
    all,
  };
  const filter = picked ?? (lists.check.length ? 'check' : lists.ready.length ? 'ready' : 'all');
  const list = lists[filter];
  const shown = all.find((p) => id(p) === open) ?? null;

  const close = () => {
    setAsk(null);
    setOpen(null);
  };
  const act = (p: AdminPrize, action: PrizeAction, why?: string) => {
    run.mutate(
      { p, action, ...(why ? { reason: why } : {}) },
      {
        onSuccess: (name) => {
          close();
          if (action === 'replace') toast(t('admin.prizes.newWinner', { name }));
        },
      },
    );
  };
  const copy = async (p: AdminPrize) => {
    try {
      await Clipboard.write({ string: p.account });
      toast(t('admin.prizes.copied'));
    } catch {
      toastError(t('errors.copyFailed'));
    }
  };

  return (
    <div className="flex flex-col gap-3 ps-4 pe-4 py-4">
      <p className="text-sm text-sub">{t('admin.prizes.intro')}</p>
      <div role="group" aria-label={t('admin.prizes.filters')} className="flex gap-2">
        {(['check', 'ready', 'all'] as const).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={f === filter}
            onClick={() => {
              setPicked(f);
            }}
            className="h-11 flex-1 rounded-pill bg-chip px-2 text-sm font-semibold whitespace-nowrap aria-pressed:bg-primary aria-pressed:text-on-primary"
          >
            {t(`admin.prizes.filter.${f}`, { n: formatCount(lists[f].length) })}
          </button>
        ))}
      </div>
      {list.length ? (
        <ul className="flex flex-col gap-2.5">
          {list.map((p) => {
            const alert = needsCheck(p) && (p.status === 'ready' || p.status === 'none');
            const state = alert ? 'alert' : p.replaced ? 'replaced' : p.status;
            return (
              <li
                key={id(p)}
                aria-label={p.name}
                className={cn(
                  'rounded-2xl border bg-surface p-3',
                  p.status === 'review' || (p.status === 'rejected' && !p.replaced)
                    ? 'border-danger'
                    : alert
                      ? 'border-gold'
                      : p.status === 'ready'
                        ? 'border-ok'
                        : 'border-line',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 truncate font-bold">
                    {p.rank ? `${formatCount(p.rank)}. ` : ''}
                    {p.name}
                  </p>
                  <span className="shrink-0 rounded-pill bg-chip px-2.5 text-xs leading-6 font-semibold">
                    {t(`admin.prizes.state.${state}`)}
                  </span>
                </div>
                <p className="text-sm text-sub">
                  {p.title} • {formatDateTime(p.drawn_at)}
                </p>
                {p.method ? (
                  <p className="text-sm">
                    {t(`wallet.methods.${p.method}`)} <bdi dir="ltr">{p.account}</bdi> •{' '}
                    {p.full_name}
                  </p>
                ) : null}
                {p.status === 'review' ? (
                  <p className="text-sm font-semibold text-danger">⚠ {t('admin.prizes.held')}</p>
                ) : alert ? (
                  <p className="text-sm font-semibold text-gold-ink">
                    👁 {t('admin.prizes.alert')}: {p.links[0]?.name}
                  </p>
                ) : p.reason ? (
                  <p className="text-sm text-danger">{p.reason}</p>
                ) : null}
                <div className="mt-2 flex flex-wrap gap-2">
                  {p.status === 'rejected' && !p.replaced ? (
                    <Button
                      variant="primary"
                      onClick={() => {
                        setAsk({ p, action: 'replace' });
                      }}
                    >
                      {t('admin.prizes.replace')}
                    </Button>
                  ) : null}
                  {p.status === 'ready' && !alert ? (
                    <Button
                      variant="primary"
                      onClick={() => {
                        setAsk({ p, action: 'paid' });
                      }}
                    >
                      {t('admin.prizes.paid')}
                    </Button>
                  ) : null}
                  {p.account && p.status === 'ready' && !alert ? (
                    <Button onClick={() => void copy(p)}>{t('admin.prizes.copy')}</Button>
                  ) : null}
                  {p.status === 'none' ? (
                    <>
                      <Button
                        disabled={run.isPending}
                        onClick={() => {
                          act(p, 'remind');
                        }}
                      >
                        {t('admin.prizes.remind')}
                      </Button>
                      <Button
                        onClick={() => {
                          setAsk({ p, action: 'paid' });
                        }}
                      >
                        {t('admin.prizes.paid')}
                      </Button>
                    </>
                  ) : null}
                  {p.replaced || p.status === 'paid' ? null : (
                    <Button
                      variant={needsCheck(p) && p.status !== 'rejected' ? 'primary' : 'secondary'}
                      onClick={() => {
                        setOpen(id(p));
                      }}
                    >
                      {needsCheck(p) && p.status !== 'rejected'
                        ? t('admin.prizes.check')
                        : t('admin.prizes.open')}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="py-8 text-center text-sm text-sub">{t('admin.prizes.empty')}</p>
      )}

      <Sheet
        open={shown !== null && ask === null}
        onOpenChange={(o) => {
          if (!o) setOpen(null);
        }}
        title={shown ? t('admin.prizes.reviewTitle', { name: shown.name }) : ''}
      >
        {shown ? (
          <Review
            p={shown}
            busy={run.isPending}
            act={(action) => {
              act(shown, action);
            }}
            onReject={() => {
              setReason('');
              setAsk({ p: shown, action: 'reject' });
            }}
          />
        ) : null}
      </Sheet>
      <ConfirmSheet
        open={ask !== null}
        danger={ask?.action === 'reject'}
        title={ask ? t(`admin.prizes.${ask.action}Title`, { name: ask.p.name }) : ''}
        body={ask ? t(`admin.prizes.${ask.action}Body`, { name: ask.p.name }) : ''}
        confirmLabel={
          ask?.action === 'replace'
            ? t('admin.prizes.replace')
            : ask?.action === 'reject'
              ? t('admin.prizes.reject')
              : t('admin.prizes.paid')
        }
        busy={run.isPending}
        onClose={() => {
          setAsk(null);
        }}
        onConfirm={() => {
          if (ask) act(ask.p, ask.action, reason);
        }}
      >
        {ask?.action === 'paid' && ask.p.status === 'none' ? (
          <p className="rounded-2xl bg-gold-soft p-3 text-sm font-bold text-gold-ink">
            {t('admin.prizes.paidNoData')}
          </p>
        ) : null}
        {ask?.action === 'reject' ? (
          <>
            <div className="flex flex-wrap gap-2">
              {(['many', 'name', 'silent'] as const).map((k) => {
                const text = t(`admin.prizes.reasons.${k}`);
                return (
                  <Button
                    key={k}
                    aria-pressed={reason === text}
                    onClick={() => {
                      setReason(text);
                    }}
                  >
                    {text}
                  </Button>
                );
              })}
            </div>
            <TextField
              label={t('admin.prizes.reason')}
              maxLength={200}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
              }}
            />
          </>
        ) : null}
      </ConfirmSheet>
    </div>
  );
}
