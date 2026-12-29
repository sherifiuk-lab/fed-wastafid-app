import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';
import { getPointsSources, type KhawaterAward, type PointSource } from '@/api/pointsSources';
import { toast } from '@/components/ui/toast';
import { queryKeys } from '@/features/account/queries';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';

export const pointsSourcesKey = ['points-sources'] as const;

/** Which ways of earning pay now (admin «مصادر النقاط»). */
export function usePointsSources() {
  return useQuery({
    queryKey: pointsSourcesKey,
    queryFn: getPointsSources,
    staleTime: 60_000,
  });
}

/** Is this source off? Waits for the list once (for actions that run as the app opens). */
export async function sourceIsOff(queryClient: QueryClient, source: PointSource): Promise<boolean> {
  try {
    const list = await queryClient.query({
      queryKey: pointsSourcesKey,
      queryFn: getPointsSources,
      staleTime: 60_000,
    });
    return list.find((s) => s.key === source)?.on === false;
  } catch {
    return false;
  }
}

/** Where the member goes to earn from each source; none for the ones that happen by themselves. */
export const SOURCE_ROUTE: Partial<Record<PointSource, string>> = {
  contacts: '/',
  share: '/rewards/coupons',
  link_open: '/',
  referral: '/',
  post: '/khawater',
  comment: '/khawater',
  post_share: '/khawater',
  live_like: '/khawater',
  live_watch: '/khawater',
};

/** The source a member just used and that pays nothing now (shows «اجمع نقاط من…»). */
export const usePointsOff = create<{ source: PointSource | null }>()(() => ({ source: null }));

/** Shown once a session per source, so a member is not stopped every time. */
const shown = new Set<PointSource>();

/** Tells the member that this source pays nothing now, and where points are paid. */
export function notifyPointsOff(source: PointSource) {
  if (shown.has(source)) return;
  shown.add(source);
  usePointsOff.setState({ source });
}

/** Is this source off? With `notify`, also tells the member where points are paid now. */
export function useSourceOff() {
  const { data } = usePointsSources();
  return useCallback(
    (source: PointSource, notify = true): boolean => {
      const off = data?.find((s) => s.key === source)?.on === false;
      if (off && notify) notifyPointsOff(source);
      return off;
    },
    [data],
  );
}

/** After a «خاطرة», a comment or a share: «+5 نقاط», or where points are paid now. */
export function useKhawaterPoints() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone);
  return useCallback(
    (source: 'post' | 'comment' | 'post_share', award: KhawaterAward) => {
      if (award.awarded > 0 && award.fresh) {
        toast(t('points.earned', { n: formatCount(award.awarded) }));
        if (phone) void queryClient.invalidateQueries({ queryKey: queryKeys.points(phone) });
      } else if (!award.on) {
        notifyPointsOff(source);
      } else if (award.capped && award.fresh && source === 'post') {
        toast(t('points.postsCapped'));
      }
    },
    [phone, queryClient, t],
  );
}
