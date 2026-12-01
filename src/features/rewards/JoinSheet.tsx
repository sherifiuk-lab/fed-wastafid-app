import { useTranslation } from 'react-i18next';
import type { DrawItem } from '@/api/draws';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { formatCount } from '@/lib/format';
import { formatCountdownLength } from './format';
import { useJoinDraw } from './useJoinDraw';

/** Confirmation before joining: says how many points will be deducted. */
export function JoinSheet({
  item,
  balance,
  onClose,
}: {
  item: DrawItem | null;
  balance: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const join = useJoinDraw();
  return (
    <Sheet
      open={item !== null}
      onOpenChange={(o) => !o && onClose()}
      title={item ? t('rewards.confirm.title', { title: item.title }) : ''}
    >
      {item ? (
        <div className="flex flex-col gap-4 pb-2 text-center">
          <div aria-hidden className="text-4xl">
            🎁
          </div>
          <p className="text-base">
            {item.deduct
              ? t('rewards.confirm.deduct', {
                  points: formatCount(item.points),
                  have: formatCount(balance),
                })
              : t('rewards.confirm.noDeduct', { points: formatCount(item.points) })}
          </p>
          <p className="text-sm text-sub">
            {t('rewards.confirm.rules', {
              min: formatCount(item.min),
              countdown: formatCountdownLength(t, item.countdownMinutes),
            })}
          </p>
          <div className="flex gap-2">
            <Button size="lg" className="flex-1" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              size="lg"
              className="flex-1"
              disabled={join.isPending}
              onClick={() => {
                join.mutate(item.rewardId, { onSettled: onClose });
              }}
            >
              {join.isPending ? t('common.loading') : t('rewards.confirm.join')}
            </Button>
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}
