import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getMyAdFollowers } from '@/api/advertisers';
import { Sheet } from '@/components/ui/Sheet';
import { MemberFace } from '@/features/follows/MemberFace';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-0.5 py-3">
      <span className="text-2xl font-extrabold tabular-nums text-brand">{formatCount(value)}</span>
      <span className="text-xs text-sub">{label}</span>
    </div>
  );
}

/** «متابعيني»: the advertiser's followers with a small summary (total, new this week, by governorate). */
export function AdFollowersSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone ?? '');
  const q = useQuery({
    queryKey: ['my-ad-followers', phone],
    queryFn: () => getMyAdFollowers(phone),
    enabled: open && Boolean(phone),
    staleTime: 30_000,
    retry: false,
  });
  const d = q.data;
  const top = d?.by_governorate.slice(0, 5) ?? [];
  const max = top[0]?.count ?? 1;
  const since = (iso: string) =>
    new Date(iso).toLocaleDateString('ar-EG', {
      timeZone: 'Africa/Cairo',
      day: 'numeric',
      month: 'short',
    });

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t('advertiser.followers.title')}>
      {q.isPending ? (
        <p className="py-6 text-center text-sm text-sub">{t('common.loading')}</p>
      ) : !d ? (
        <p className="py-6 text-center text-sm text-sub">{t('advertiser.followers.unavailable')}</p>
      ) : (
        <div className="flex flex-col gap-4 pb-2">
          <div className="flex divide-x divide-line rounded-sheet border border-line rtl:divide-x-reverse">
            <Stat value={d.total} label={t('advertiser.followers.total')} />
            <Stat value={d.new_week} label={t('advertiser.followers.newWeek')} />
            <Stat value={d.by_governorate.length} label={t('advertiser.followers.govs')} />
          </div>

          {top.length > 0 ? (
            <section>
              <h3 className="mb-2 text-sm font-bold">{t('advertiser.followers.byGov')}</h3>
              <ul className="flex flex-col gap-2">
                {top.map((g) => (
                  <li key={g.name} className="flex items-center gap-3 text-sm">
                    <span className="w-24 shrink-0 truncate">{g.name}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-pill bg-chip">
                      <span
                        className="block h-full rounded-pill bg-brand"
                        style={{
                          width: `${String(Math.max(6, Math.round((g.count / max) * 100)))}%`,
                        }}
                      />
                    </span>
                    <span className="w-8 shrink-0 text-end font-bold tabular-nums">
                      {formatCount(g.count)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {d.followers.length === 0 ? (
            <p className="rounded-chip bg-chip p-4 text-center text-sm text-sub">
              {t('advertiser.followers.empty')}
            </p>
          ) : (
            <section>
              <h3 className="text-sm font-bold">{t('advertiser.followers.list')}</h3>
              <ul className="divide-y divide-line">
                {d.followers.map((f) => (
                  <li key={f.id} className="flex items-center gap-3 py-2.5">
                    <MemberFace card={f} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">{f.name}</span>
                      <span className="block truncate text-xs text-sub">
                        {f.governorate || t('advertiser.followers.noGov')}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-sub">{since(f.since)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </Sheet>
  );
}
