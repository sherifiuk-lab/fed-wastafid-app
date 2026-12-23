import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { deleteMyAd, getMyAds, getMyFollowerCount, type MyAd } from '@/api/advertisers';
import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { toast, toastError } from '@/components/ui/toast';
import { queryKeys } from '@/features/account/queries';
import { useErrorText } from '@/features/account/useErrorText';
import { formatDateTime } from '@/features/rewards/format';
import { AdTile } from '@/features/home/AdTile';
import { formatCompact } from '@/lib/format';
import { useSession } from '@/state/session';
import { AdFollowersSheet } from './AdFollowersSheet';
import { useAdvertiserSheets } from './sheetsStore';

const myAdsKey = (phone: string) => ['my-ads', phone] as const;

const statusChip: Record<string, string> = {
  pending: 'bg-gold-soft text-gold-ink',
  published: 'bg-chip text-ok',
  rejected: 'bg-chip text-danger',
};

type Sort = 'newest' | 'views' | 'opens' | 'status';
const SORTS: readonly Sort[] = ['newest', 'views', 'opens', 'status'];
const STATUS_RANK: Record<string, number> = { pending: 0, published: 1, rejected: 2 };

function sortAds(ads: readonly MyAd[], sort: Sort): MyAd[] {
  const byNewest = (a: MyAd, b: MyAd) => Date.parse(b.created_at) - Date.parse(a.created_at);
  return [...ads].sort((a, b) => {
    if (sort === 'views') return b.views - a.views || byNewest(a, b);
    if (sort === 'opens') return b.opens - a.opens || byNewest(a, b);
    if (sort === 'status')
      return (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9) || byNewest(a, b);
    return byNewest(a, b);
  });
}

/** The signed-in advertiser's own ads: sort, edit, delete, and each ad's views and opens. */
export function MyAdsList({ createButton = true }: { createButton?: boolean }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const open = useAdvertiserSheets((s) => s.open);
  const q = useQuery({
    queryKey: myAdsKey(phone),
    queryFn: () => getMyAds(phone),
    enabled: Boolean(phone),
    refetchInterval: 15_000,
  });
  const followers = useQuery({
    queryKey: ['my-followers', phone],
    queryFn: () => getMyFollowerCount(phone),
    enabled: Boolean(phone),
    refetchInterval: 60_000,
  });
  const [sort, setSort] = useState<Sort>('newest');
  const [showFollowers, setShowFollowers] = useState(false);
  const [deleting, setDeleting] = useState<MyAd | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => deleteMyAd(phone, id),
    onSuccess: () => {
      toast(t('admin.ads.deleted'));
      setDeleting(null);
      void queryClient.invalidateQueries({ queryKey: myAdsKey(phone) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.ads });
    },
    onError: (e) => toastError(errorText(e)),
  });
  const ads = sortAds(q.data ?? [], sort);
  return (
    <div className="flex flex-col gap-3 pb-2">
      {createButton ? (
        <Button variant="primary" onClick={() => open('ad')} className="self-start">
          + {t('advertiser.create.ad')}
        </Button>
      ) : null}
      {/* Followers and the sort choices share one line (it scrolls sideways on phones). */}
      <div className="-mx-4 flex [scrollbar-width:none] items-center gap-1.5 overflow-x-auto px-4 py-1">
        {followers.data !== undefined ? (
          <button
            type="button"
            onClick={() => setShowFollowers(true)}
            className="h-8 shrink-0 rounded-pill bg-read-soft px-3 text-sm font-semibold text-read hover:opacity-90"
          >
            {t('advertiser.followersBadge', { count: formatCompact(followers.data) })} ›
          </button>
        ) : null}
        {ads.length > 1 ? (
          <div role="group" aria-label={t('advertiser.sort.label')} className="contents">
            {SORTS.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={sort === s}
                onClick={() => setSort(s)}
                className="h-8 shrink-0 rounded-pill bg-chip px-3 text-sm font-semibold ring-offset-2 ring-offset-surface aria-pressed:bg-ink aria-pressed:text-on-ink"
              >
                {t(`advertiser.sort.${s}`)}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {q.isPending ? (
        <p className="py-6 text-center text-sm text-sub">{t('common.loading')}</p>
      ) : ads.length === 0 ? (
        <p className="py-6 text-center text-sm text-sub">{t('advertiser.noAds')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {ads.map((ad) => (
            <li key={ad.id} className="flex">
              <AdTile
                ad={ad}
                top={
                  <span
                    className={`self-start rounded-chip px-2 py-0.5 text-xs font-semibold ${statusChip[ad.status] ?? ''}`}
                  >
                    {t(`advertiser.status.${ad.status}`)}
                  </span>
                }
                bottom={
                  <>
                    {ad.status === 'rejected' && ad.review_note ? (
                      <p className="text-xs text-danger">
                        {t('advertiser.reason', { note: ad.review_note })}
                      </p>
                    ) : null}
                    {ad.expires_at ? (
                      <p className="text-xs text-sub tabular-nums">
                        {t('admin.ads.until', { date: formatDateTime(ad.expires_at) })}
                      </p>
                    ) : null}
                    <div className="flex gap-1.5 pt-1">
                      <Button size="sm" onClick={() => open('ad', { ad })}>
                        {t('advertiser.edit')}
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => setDeleting(ad)}>
                        {t('admin.ads.delete')}
                      </Button>
                    </div>
                  </>
                }
              />
            </li>
          ))}
        </ul>
      )}
      <ConfirmSheet
        open={deleting !== null}
        danger
        title={t('advertiser.deleteTitle', { title: deleting?.title ?? '' })}
        body={t('admin.ads.deleteBody')}
        confirmLabel={t('admin.ads.delete')}
        busy={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id);
        }}
      />
      <AdFollowersSheet open={showFollowers} onOpenChange={setShowFollowers} />
    </div>
  );
}
