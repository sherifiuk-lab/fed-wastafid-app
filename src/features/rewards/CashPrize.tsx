import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sendPrizeAccount, type CashPrize, type PayMethod } from '@/api/prizes';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { cn } from '@/components/ui/cn';
import { toast } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { useSession } from '@/state/session';
import { CASH_LOOK, cashKey } from './cashPrizes';

export function CashStatus({ prize }: { prize: CashPrize }) {
  const { t } = useTranslation();
  const look = CASH_LOOK[prize.status];
  return (
    <div
      role="status"
      className={cn(
        'flex items-start gap-3 rounded-2xl border bg-chip p-3 text-start',
        look.border,
      )}
    >
      <span aria-hidden className="text-xl">
        {look.icon}
      </span>
      <div className="min-w-0">
        <p className="font-bold">{t(`rewards.cash.status.${prize.status}`)}</p>
        <p className="text-sm text-sub">
          {prize.status === 'rejected'
            ? t('rewards.cash.reason', { reason: prize.reason })
            : prize.status === 'paid' && prize.tail && prize.method
              ? t('rewards.cash.paidTo', {
                  method: t(`wallet.methods.${prize.method}`),
                  tail: prize.tail,
                })
              : t(`rewards.cash.body.${prize.status}`)}
        </p>
      </div>
    </div>
  );
}

/** «الفلوس توصلك على إيه؟»: asked once, from inside the winning account. */
export function CashForm({ prize }: { prize: CashPrize }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const [method, setMethod] = useState<PayMethod>('instapay');
  const [account, setAccount] = useState('');
  const [fullName, setFullName] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const methodName = t(`wallet.methods.${method}`);

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const list = await sendPrizeAccount(phone, prize.round_id, {
        method,
        account,
        fullName,
        confirm,
      });
      queryClient.setQueryData(cashKey(phone), list);
      toast(t('rewards.cash.done'));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-3 text-start"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <p id="cash-method" className="font-bold">
        {t('rewards.cash.where')}
      </p>
      <div role="radiogroup" aria-labelledby="cash-method" className="grid grid-cols-2 gap-2">
        {(['instapay', 'vodafone'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={method === m}
            onClick={() => {
              setMethod(m);
            }}
            className={cn(
              'h-11 rounded-pill text-sm font-bold',
              method === m ? 'bg-primary text-on-primary' : 'bg-chip',
            )}
          >
            {t(`wallet.methods.${m}`)}
          </button>
        ))}
      </div>
      <TextField
        label={t('rewards.cash.fullName', { method: methodName })}
        value={fullName}
        autoComplete="name"
        maxLength={80}
        onChange={(e) => {
          setFullName(e.target.value);
        }}
      />
      <TextField
        label={
          method === 'vodafone' ? t('wallet.withdraw.vodafone') : t('wallet.withdraw.instapay')
        }
        dir="ltr"
        inputMode={method === 'vodafone' ? 'numeric' : 'email'}
        value={account}
        maxLength={60}
        onChange={(e) => {
          setAccount(e.target.value);
        }}
      />
      <label className="flex min-h-tap cursor-pointer items-center gap-2.5 text-sm font-semibold">
        <input
          type="checkbox"
          checked={confirm}
          onChange={(e) => {
            setConfirm(e.target.checked);
          }}
          className="size-5 shrink-0 accent-ink"
        />
        {t('rewards.cash.confirm')}
      </label>
      {error ? (
        <p role="alert" className="text-sm font-bold text-danger">
          {error}
        </p>
      ) : null}
      <Button
        type="submit"
        variant="primary"
        size="lg"
        block
        disabled={busy || !confirm || !account.trim() || !fullName.trim()}
      >
        {busy ? t('common.loading') : t('rewards.cash.send')}
      </Button>
      <p className="rounded-2xl bg-chip p-3 text-sm">
        <span aria-hidden>🔒</span> {t('rewards.cash.private')}
      </p>
    </form>
  );
}
