import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getBirthdayAdminStats, setBirthdayEnabled } from '@/api/admin';
import { Button } from '@/components/ui/Button';
import { toast } from '@/components/ui/toast';
import { MONTHS } from '@/features/birthday/date';
import { formatCount } from '@/lib/format';
import { useAdminMutation } from './useAdminMutation';

function Tile({ value, label }: { value: number; label: string }) {
  return (
    <div className="px-3 py-3">
      <span className="block text-xl font-bold tabular-nums">{formatCount(value)}</span>
      <span className="block text-xs text-sub">{label}</span>
    </div>
  );
}

/** Numbers that decide whether the next «ميلادي» phase is worth building. */
export function BirthdaySection() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'birthday'], queryFn: getBirthdayAdminStats });
  const toggle = useAdminMutation((on: boolean) => setBirthdayEnabled(on));
  if (!q.data) return <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>;
  const d = q.data;
  const percent = d.members > 0 ? Math.round((d.registered / d.members) * 100) : 0;
  const peak = Math.max(1, ...d.by_month);
  return (
    <div className="divide-y divide-line">
      <div className="flex items-center justify-between gap-3 ps-4 pe-4 py-3">
        <p className="text-sm">
          {d.enabled ? t('admin.birthday.on') : t('admin.birthday.off')}
          <span className="block text-xs text-sub">{t('admin.birthday.switchHint')}</span>
        </p>
        <Button
          variant={d.enabled ? 'danger' : 'primary'}
          disabled={toggle.isPending}
          onClick={() => {
            toggle.mutate(!d.enabled, {
              onSuccess: () => {
                toast(t(d.enabled ? 'admin.birthday.nowOff' : 'admin.birthday.nowOn'));
                void queryClient.invalidateQueries({ queryKey: ['admin', 'birthday'] });
              },
            });
          }}
        >
          {d.enabled ? t('admin.birthday.turnOff') : t('admin.birthday.turnOn')}
        </Button>
      </div>
      <div className="grid grid-cols-2 divide-x divide-y divide-line border-b border-line sm:grid-cols-3">
        <Tile value={d.members} label={t('admin.birthday.members')} />
        <Tile value={d.registered} label={t('admin.birthday.registered')} />
        <Tile value={d.with_year} label={t('admin.birthday.withYear')} />
        <Tile value={d.counted_today} label={t('admin.birthday.today')} />
        <Tile value={d.active_7d} label={t('admin.birthday.week')} />
        <Tile value={d.active_30d} label={t('admin.birthday.month')} />
        <Tile value={d.sharing} label={t('admin.birthday.sharing')} />
        <Tile value={d.reminders} label={t('admin.birthday.reminders')} />
        <Tile value={d.gifts_this_year} label={t('admin.birthday.gifts')} />
        <Tile value={d.badges_on} label={t('admin.birthday.badges')} />
        <Tile value={d.challenge_this_month} label={t('admin.birthday.challenge')} />
      </div>
      <p className="ps-4 pe-4 py-3 text-sm text-sub">{t('admin.birthday.rate', { percent })}</p>
      <section className="ps-4 pe-4 py-4">
        <h3 className="mb-2 text-base font-bold">{t('admin.birthday.byMonth')}</h3>
        <ul className="flex flex-col gap-1.5">
          {d.by_month.map((n, i) => (
            <li key={MONTHS[i]} className="flex items-center gap-2 text-sm">
              <span className="w-16 shrink-0">{MONTHS[i]}</span>
              <span className="flex h-3 flex-1 overflow-hidden rounded-pill bg-chip" aria-hidden>
                <span
                  className="h-full rounded-pill bg-brand"
                  style={{ width: `${String(Math.round((n / peak) * 100))}%` }}
                />
              </span>
              <span className="w-12 shrink-0 text-end tabular-nums">{formatCount(n)}</span>
            </li>
          ))}
        </ul>
      </section>
      {d.wishes.length > 0 ? (
        <section className="ps-4 pe-4 py-4">
          <h3 className="mb-2 text-base font-bold">{t('admin.birthday.wishes')}</h3>
          <ul className="flex flex-col gap-1.5 text-sm">
            {d.wishes.map((w, i) => (
              <li key={`${String(i)}-${w}`} className="rounded-chip bg-chip px-3 py-2">
                {w}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="ps-4 pe-4 py-4">
        <h3 className="mb-2 text-base font-bold">{t('admin.birthday.governorates')}</h3>
        <ol className="divide-y divide-line">
          {d.top_governorates.map((g, i) => (
            <li key={g.governorate} className="flex justify-between py-2 text-sm">
              <span>
                {formatCount(i + 1)}. {g.governorate}
              </span>
              <span className="tabular-nums text-sub">{formatCount(g.count)}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
