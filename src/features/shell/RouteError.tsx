import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useRouteError } from 'react-router';
import { Button } from '@/components/ui/Button';
import { isChunkLoadError, reloadFresh } from '@/lib/chunkError';
import { reportClientError } from '@/lib/errorLog';

const RELOAD_KEY = 'fw_chunk_reload_at';

/**
 * Shown instead of a page that crashed while drawing, so the member sees a way back instead
 * of a white screen. `full` is the last resort outside the app's header and tabs.
 */
export function RouteError({ full = false }: { full?: boolean }) {
  const { t } = useTranslation();
  const error = useRouteError();
  const chunk = isChunkLoadError(error);

  useEffect(() => {
    console.error('Page crashed', error);
    const reported = reportClientError(error);
    // Old code files after an update: one automatic reload fetches the new version.
    if (!chunk) return;
    try {
      const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
      if (Date.now() - last < 60_000) return;
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    } catch {
      return;
    }
    // After the report is out: reloading first cancelled it.
    void reported.then(() => reloadFresh(error));
  }, [error, chunk]);

  return (
    <section
      role="alert"
      className={`flex flex-col items-center gap-3 ps-4 pe-4 py-12 text-center ${full ? 'min-h-dvh justify-center' : ''}`}
    >
      <h2 className="text-xl font-bold">{t('pageError.title')}</h2>
      <p className="text-sm text-sub">{t('pageError.body')}</p>
      <Button
        variant="primary"
        onClick={() => {
          if (chunk) void reloadFresh(error);
          else window.location.reload();
        }}
      >
        {t('common.retry')}
      </Button>
      {full ? (
        <a href="#/" className="text-sm font-semibold text-brand underline">
          {t('pageError.home')}
        </a>
      ) : (
        <Link to="/" className="text-sm font-semibold text-brand underline">
          {t('pageError.home')}
        </Link>
      )}
    </section>
  );
}
