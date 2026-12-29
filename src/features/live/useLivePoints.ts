import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { LiveState } from '@/api/live';
import { toast } from '@/components/ui/toast';
import { queryKeys } from '@/features/account/queries';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';

/** «+1 نقطة» when the broadcast pays me. */
export function useLivePoints(state: LiveState | null) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const before = useRef<number | null>(null);
  const points = state?.mine.points;
  useEffect(() => {
    if (points === undefined) return;
    const more = before.current === null ? 0 : points - before.current;
    before.current = points;
    if (more <= 0) return;
    toast(t('points.earned', { n: formatCount(more) }));
    void qc.invalidateQueries({ queryKey: queryKeys.points(phone) });
  }, [points, phone, qc, t]);
}
