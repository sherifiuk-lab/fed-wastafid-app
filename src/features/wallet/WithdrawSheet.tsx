import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { withdraw, type Wallet } from '@/api/wallet';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { toast } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { useSession } from '@/state/session';
import { money } from './money';
import { budgetKey, walletKey } from './queries';

/** «اسحب فلوسك»: Vodafone Cash or InstaPay; the first time the full name and a confirmation
 * that the wallet is in the member's name (no national ID). */
export function WithdrawSheet({
  wallet,
  open,
  onClose,
}: {
  wallet: Wallet;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const p = wallet.profile;
  const [method, setMethod] = useState<'vodafone' | 'instapay'>(p?.method ?? 'vodafone');
  const [account, setAccount] = useState(p?.account ?? phone);
  const [fullName, setFullName] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const w = await withdraw(phone, { method, account, fullName, confirm });
      queryClient.setQueryData(walletKey(phone), w);
      void queryClient.invalidateQueries({ queryKey: budgetKey(phone) });
      toast(t('wallet.withdraw.sent'));
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('wallet.withdraw.title')}
      description={t('wallet.withdraw.body', { v: money(wallet.available) })}
    >
      <div className="flex flex-col gap-3 pb-2">
        <div
          role="radiogroup"
          aria-label={t('wallet.withdraw.method')}
          className="grid grid-cols-2 gap-2"
        >
          {(['vodafone', 'instapay'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={method === m}
              onClick={() => {
                setMethod(m);
              }}
              className={cn(
                'flex h-14 items-center justify-center gap-2 rounded-chip border-2 font-bold',
                method === m ? 'border-brand bg-read-soft text-ink' : 'border-line',
              )}
            >
              <span aria-hidden>{m === 'vodafone' ? '📱' : '🏦'}</span>
              {t(`wallet.methods.${m}`)}
            </button>
          ))}
        </div>
        <TextField
          label={
            method === 'vodafone' ? t('wallet.withdraw.vodafone') : t('wallet.withdraw.instapay')
          }
          dir="ltr"
          inputMode={method === 'vodafone' ? 'numeric' : 'email'}
          value={account}
          onChange={(e) => {
            setAccount(e.target.value);
          }}
        />
        {p ? (
          <p className="rounded-chip bg-chip p-3 text-sm">
            {t('wallet.withdraw.to', { name: p.full_name })}
          </p>
        ) : (
          <>
            <p className="rounded-chip bg-gold-soft p-3 text-xs font-bold text-gold-ink">
              {t('wallet.withdraw.idOnce')}
            </p>
            <TextField
              label={t('wallet.withdraw.fullName')}
              value={fullName}
              autoComplete="name"
              onChange={(e) => {
                setFullName(e.target.value);
              }}
            />
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={confirm}
                onChange={(e) => {
                  setConfirm(e.target.checked);
                }}
                className="mt-1 size-5 shrink-0 accent-[var(--color-ink)]"
              />
              <span>{t('wallet.withdraw.confirm')}</span>
            </label>
          </>
        )}
        {error ? (
          <p role="alert" className="text-sm font-bold text-danger">
            {error}
          </p>
        ) : null}
        <Button variant="primary" disabled={busy || (!p && !confirm)} onClick={() => void submit()}>
          {t('wallet.withdraw.submit', { v: money(wallet.available) })}
        </Button>
        <p className="text-center text-xs text-sub">{t('wallet.withdraw.review')}</p>
      </div>
    </Sheet>
  );
}
