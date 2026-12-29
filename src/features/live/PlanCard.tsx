import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cancelLivePlan, remindLive, type LivePlan } from '@/api/live';
import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { MemberFace } from '@/features/follows/MemberFace';
import { formatDateTime } from '@/features/rewards/format';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';

/** An announced broadcast: who, when, and «فكّرني» (or «الغي» for its host and the admin). */
export function PlanCard({ plan: p }: { plan: LivePlan }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const qc = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const [asking, setAsking] = useState(false);
  const settle = {
    onError: (e: unknown) => {
      toastError(errorText(e));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['live', 'now'] }),
  };
  const remind = useMutation({
    mutationFn: (on: boolean) => remindLive(phone, p.id, on),
    onSuccess: (_, on) => {
      if (on) toast(t('live.remindDone'));
    },
    ...settle,
  });
  const cancel = useMutation({
    mutationFn: () => cancelLivePlan(phone, p.id),
    onSuccess: () => {
      setAsking(false);
      toast(t('live.planCancelled'));
    },
    ...settle,
  });
  return (
    <article
      aria-label={t('live.planOf', { name: p.host.name })}
      className="flex flex-wrap items-center gap-3 border-y border-line bg-surface px-4 py-3"
    >
      <MemberFace card={p.host} size={44} />
      <div className="min-w-40 flex-1">
        <p className="truncate font-extrabold">{p.host.name}</p>
        <p className="text-[13px] font-bold text-danger">
          {t('live.planSoon', { date: formatDateTime(p.starts_at) })}
        </p>
        {p.title ? <p className="text-sm break-words">{p.title}</p> : null}
        {p.waiting > 0 ? (
          <p className="text-xs text-sub">{t('live.planWaiting', { n: formatCount(p.waiting) })}</p>
        ) : null}
      </div>
      <div className="flex gap-2">
        {p.mine ? null : (
          <Button
            variant={p.reminded ? 'secondary' : 'primary'}
            aria-pressed={p.reminded}
            disabled={remind.isPending}
            onClick={() => {
              remind.mutate(!p.reminded);
            }}
          >
            {p.reminded ? t('live.reminded') : t('live.remind')}
          </Button>
        )}
        {p.can_cancel ? (
          <Button
            onClick={() => {
              setAsking(true);
            }}
          >
            {t('live.planCancel')}
          </Button>
        ) : null}
      </div>
      <ConfirmSheet
        open={asking}
        title={t('live.planCancelTitle')}
        confirmLabel={t('live.planCancel')}
        danger
        busy={cancel.isPending}
        onConfirm={() => {
          cancel.mutate();
        }}
        onClose={() => {
          setAsking(false);
        }}
      />
    </article>
  );
}
