import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';

/** Loads the next page when the end of the list comes into view. */
export function MoreOnScroll({ more, busy }: { more: () => void; busy: boolean }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((e) => {
      if (e.some((x) => x.isIntersecting)) more();
    });
    io.observe(el);
    return () => {
      io.disconnect();
    };
  }, [more]);
  return (
    <div ref={ref} className="flex justify-center py-4">
      <Button disabled={busy} onClick={more}>
        {busy ? t('common.loading') : t('khawater.loadMore')}
      </Button>
    </div>
  );
}
