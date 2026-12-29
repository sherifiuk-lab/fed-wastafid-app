import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getAdminPointSources,
  saveAdminPointSources,
  type AdminPointSources,
} from '@/api/pointsSources';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { cn } from '@/components/ui/cn';
import { pointsSourcesKey } from '@/features/points/sources';
import { useAdminMutation } from './useAdminMutation';

const KEY = ['admin', 'points-sources'] as const;
const MAX = 100000;

function Form({ initial }: { initial: AdminPointSources }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [v, setV] = useState(initial);
  const [bad, setBad] = useState(false);
  const save = useAdminMutation(async (x: AdminPointSources) => {
    await saveAdminPointSources(x);
    void queryClient.invalidateQueries({ queryKey: pointsSourcesKey });
  }, t('admin.saved'));
  const set = (i: number, patch: Partial<AdminPointSources['sources'][number]>) => {
    setV({ ...v, sources: v.sources.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  };
  const ok = (n: number) => Number.isInteger(n) && n >= 0 && n <= MAX;

  return (
    <form
      noValidate
      className="flex flex-col gap-3 ps-4 pe-4 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        const valid =
          v.sources.every((s) => ok(s.points)) &&
          ok(v.khawaterCap) &&
          ok(v.postsCap) &&
          Object.values(v.live).every(ok);
        setBad(!valid);
        if (valid) save.mutate(v);
      }}
    >
      <p className="text-sm text-sub">{t('admin.pointsSources.hint')}</p>
      <ul className="flex flex-col divide-y divide-line rounded-chip border border-line">
        {v.sources.map((s, i) => (
          <li key={s.key} className="flex items-center gap-3 p-3">
            <button
              type="button"
              role="switch"
              aria-checked={s.on}
              aria-label={t(`points.earn.${s.key}`)}
              onClick={() => {
                set(i, { on: !s.on });
              }}
              className={cn(
                "relative h-7 w-12 shrink-0 rounded-full transition-colors after:absolute after:-inset-2 after:content-['']",
                s.on ? 'bg-brand' : 'bg-[#c9d1d5]',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'absolute top-1 size-5 rounded-full bg-white shadow transition-all',
                  s.on ? 'start-1' : 'end-1',
                )}
              />
            </button>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold">{t(`points.earn.${s.key}`)}</span>
              <span className={cn('block text-xs', s.on ? 'text-ok' : 'text-sub')}>
                {s.on ? t('admin.pointsSources.on') : t('admin.pointsSources.off')}
              </span>
            </span>
            <input
              aria-label={t('admin.pointsSources.points', { source: t(`points.earn.${s.key}`) })}
              inputMode="numeric"
              dir="ltr"
              value={String(s.points)}
              onChange={(e) => {
                set(i, { points: Number(e.target.value.replace(/\D/g, '') || 0) });
              }}
              className="h-11 w-20 shrink-0 rounded-chip border border-line bg-surface px-2 text-center tabular-nums"
            />
          </li>
        ))}
      </ul>
      <TextField
        label={t('admin.pointsSources.postsCap')}
        hint={t('admin.pointsSources.postsCapHint')}
        inputMode="numeric"
        dir="ltr"
        value={String(v.postsCap)}
        onChange={(e) => {
          setV({ ...v, postsCap: Number(e.target.value.replace(/\D/g, '') || 0) });
        }}
      />
      <TextField
        label={t('admin.pointsSources.khawaterCap')}
        hint={t('admin.pointsSources.khawaterCapHint')}
        inputMode="numeric"
        dir="ltr"
        value={String(v.khawaterCap)}
        onChange={(e) => {
          setV({ ...v, khawaterCap: Number(e.target.value.replace(/\D/g, '') || 0) });
        }}
      />
      {(['taps', 'minutes', 'cap'] as const).map((k) => (
        <TextField
          key={k}
          label={t(`admin.pointsSources.live.${k}`)}
          hint={t(`admin.pointsSources.live.${k}Hint`)}
          inputMode="numeric"
          dir="ltr"
          value={String(v.live[k])}
          onChange={(e) => {
            const n = Number(e.target.value.replace(/\D/g, '') || 0);
            setV({ ...v, live: { ...v.live, [k]: n } });
          }}
        />
      ))}
      {bad ? (
        <p className="text-sm font-bold text-danger">
          {t('admin.settings.errors.number', { max: MAX })}
        </p>
      ) : null}
      <Button type="submit" variant="primary" size="lg" block disabled={save.isPending}>
        {save.isPending ? t('common.saving') : t('admin.settings.save')}
      </Button>
    </form>
  );
}

/** «مصادر النقاط»: turn each way of earning on or off, and set its points. */
export function PointsSourcesSection() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: KEY, queryFn: getAdminPointSources });
  if (!q.data) return <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>;
  return <Form initial={q.data} />;
}
