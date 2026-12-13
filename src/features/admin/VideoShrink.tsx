import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';

/** Progress bar and «إلغاء» while the video is being made lighter. */
export function VideoShrinkProgress({
  progress,
  onCancel,
}: {
  progress: number | null;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  if (progress === null) return null;
  const percent = Math.round(progress * 100);
  return (
    <div className="flex flex-col gap-2" role="status">
      <p className="text-sm text-sub">{t('admin.ads.shrinking', { percent })}</p>
      <div
        className="h-2 overflow-hidden rounded-pill bg-line"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label={t('admin.ads.shrinkingLabel')}
      >
        <div
          className="h-full bg-brand transition-[width]"
          style={{ width: `${String(percent)}%` }}
        />
      </div>
      <Button onClick={onCancel} block>
        {t('admin.ads.shrinkCancel')}
      </Button>
    </div>
  );
}
