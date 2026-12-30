import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getPostLimits, savePostLimits, type PostLimits } from '@/api/posts';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { digitsOnly } from '@/lib/phone';
import { useAdminMutation } from './useAdminMutation';

const KINDS = ['photos', 'videos', 'texts'] as const;

function Form({ initial }: { initial: PostLimits }) {
  const { t } = useTranslation();
  const [v, setV] = useState(initial);
  const save = useAdminMutation(savePostLimits, t('admin.saved'));
  return (
    <form
      noValidate
      className="flex flex-col gap-3 ps-4 pe-4 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(v);
      }}
    >
      <p className="text-sm text-sub">{t('admin.khawater.limits.hint')}</p>
      {KINDS.map((k) => (
        <TextField
          key={k}
          label={t(`admin.khawater.limits.${k}`)}
          hint={v[k] === 0 ? t('admin.khawater.limits.none') : undefined}
          inputMode="numeric"
          dir="ltr"
          maxLength={4}
          value={String(v[k])}
          onChange={(e) => {
            setV({ ...v, [k]: Number(digitsOnly(e.target.value).slice(0, 4) || 0) });
          }}
        />
      ))}
      <Button type="submit" variant="primary" size="lg" disabled={save.isPending}>
        {t('admin.khawater.limits.save')}
      </Button>
    </form>
  );
}

/** «⚙️ الحدود»: how many photos, videos and written posts one member may post in a day. */
export function LimitsAdmin() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['admin', 'post-limits'], queryFn: getPostLimits });
  return q.data ? (
    <Form initial={q.data} />
  ) : (
    <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>
  );
}
