import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { planLive } from '@/api/live';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { formatDateTime } from '@/features/rewards/format';
import { useSession } from '@/state/session';

/** «حدد ميعاد»: announces a broadcast in «خواطر», with «فكّرني» for members. */
export function PlanSheet({
  open,
  title: first,
  onClose,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const qc = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const [title, setTitle] = useState<string | null>(null);
  const [at, setAt] = useState('');
  // The field is in this phone's time; members read Cairo time.
  const when = at ? new Date(at) : null;
  const valid = when !== null && !Number.isNaN(when.getTime());
  const save = useMutation({
    mutationFn: (iso: string) => planLive(phone, title ?? first, iso),
    onSuccess: () => {
      toast(t('live.planSaved'));
      void qc.invalidateQueries({ queryKey: ['live', 'now'] });
      setAt('');
      setTitle(null);
      onClose();
    },
    onError: (e) => {
      toastError(errorText(e));
    },
  });
  const field = 'h-12 w-full rounded-chip border border-line bg-surface px-4 text-base';
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('live.plan')}
    >
      <form
        className="flex flex-col gap-3 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) save.mutate(when.toISOString());
        }}
      >
        <label className="flex flex-col gap-1 text-sm font-bold">
          {t('live.title')}
          <input
            value={title ?? first}
            maxLength={80}
            onChange={(e) => {
              setTitle(e.target.value);
            }}
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-bold">
          {t('live.planWhen')}
          <input
            type="datetime-local"
            value={at}
            onChange={(e) => {
              setAt(e.target.value);
            }}
            className={field}
          />
        </label>
        {valid ? (
          <p className="text-sm text-sub">
            {t('live.planShown', { date: formatDateTime(when.toISOString()) })}
          </p>
        ) : null}
        <Button type="submit" size="lg" variant="primary" disabled={!valid || save.isPending}>
          {t('live.planSave')}
        </Button>
      </form>
    </Sheet>
  );
}
