import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { LinkRow } from '@/features/profile/LinkRow';
import { Link, useParams } from 'react-router';
import { followAdvertiser, getAdvertiserProfile } from '@/api/engagement';
import { EyeIcon } from '@/components/icons';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { formatCompact, formatCount } from '@/lib/format';
import { useSession } from '@/state/session';

/** An advertiser's public page: who they are, follow, and their live ads, rewards and coupons. */
export function AdvertiserPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const account = useSession((s) => s.account);
  const openAuth = useSession((s) => s.openAuth);
  const key = ['advertiser', id];
  const q = useQuery({ queryKey: key, queryFn: () => getAdvertiserProfile(id) });
  const follow = useMutation({
    mutationFn: (on: boolean) => followAdvertiser(account?.phone ?? '', id, on),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: key }),
    onError: (e) => toastError(errorText(e)),
  });

  if (q.isPending)
    return <p className="py-10 text-center text-sm text-sub">{t('common.loading')}</p>;
  const p = q.data;
  if (!p)
    return <p className="py-10 text-center text-sm text-sub">{t('advertiserPage.notFound')}</p>;

  return (
    <div className="divide-y divide-line">
      <section className="flex flex-col items-center gap-2 ps-4 pe-4 pt-6 pb-4 text-center">
        <Avatar name={p.name} seed={p.id} src={p.avatar || undefined} size={88} />
        <h2 className="text-xl font-bold">{p.name}</h2>
        {p.governorate ? <p className="text-sm text-sub">{p.governorate}</p> : null}
        <p className="text-sm text-sub tabular-nums">
          {t('advertiserPage.followers', { count: formatCount(p.followers) })}
        </p>
        <Button
          variant={p.following ? 'secondary' : 'primary'}
          disabled={follow.isPending}
          aria-pressed={p.following}
          onClick={() => {
            if (!account) {
              openAuth({ mode: 'signup' });
              return;
            }
            follow.mutate(!p.following);
          }}
        >
          {p.following ? t('advertiserPage.following') : t('advertiserPage.follow')}
        </Button>
        {p.following ? <p className="text-xs text-sub">{t('advertiserPage.followHint')}</p> : null}
        <LinkRow whatsapp={p.contact_whatsapp} links={p.links} />
      </section>

      <section className="ps-4 pe-4 py-4">
        <h3 className="mb-2 font-bold">{t('advertiserPage.ads')}</h3>
        {p.ads.length ? (
          <ul className="divide-y divide-line">
            {p.ads.map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{a.title}</p>
                  {a.description ? (
                    <p className="truncate text-sm text-sub">{a.description}</p>
                  ) : null}
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 text-sm text-sub tabular-nums">
                  <EyeIcon aria-hidden />
                  {formatCompact(a.views)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-sub">{t('advertiserPage.noAds')}</p>
        )}
      </section>

      {p.rewards.length ? (
        <section className="ps-4 pe-4 py-4">
          <h3 className="mb-2 font-bold">{t('advertiserPage.rewards')}</h3>
          <ul className="divide-y divide-line">
            {p.rewards.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2.5">
                <span className="min-w-0 truncate font-semibold">{r.title}</span>
                <Link
                  to={`/rewards/draw/${r.id}`}
                  className="shrink-0 text-sm font-semibold underline-offset-2 hover:underline"
                >
                  {t('rewards.points', { count: r.points })}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {p.coupons.length ? (
        <section className="ps-4 pe-4 py-4">
          <h3 className="mb-2 font-bold">{t('advertiserPage.coupons')}</h3>
          <ul className="divide-y divide-line">
            {p.coupons.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 py-2.5">
                <span className="min-w-0 truncate font-semibold">{c.title}</span>
                <Link
                  to="/rewards/coupons"
                  className="shrink-0 text-sm font-semibold underline-offset-2 hover:underline"
                >
                  {t('coupons.buy', { count: c.points_cost })}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
