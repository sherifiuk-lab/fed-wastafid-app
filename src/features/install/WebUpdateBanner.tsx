import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { useWebUpdate } from '@/lib/webUpdate';

/** «في نسخة جديدة»: shown when the site has a newer version ready; one tap switches to it. */
export function WebUpdateBanner() {
  const { t } = useTranslation();
  const waiting = useWebUpdate((s) => s.waiting);
  const snoozed = useWebUpdate((s) => s.snoozed);
  const apply = useWebUpdate((s) => s.apply);
  const busy = useWebUpdate((s) => s.busy);
  const snooze = useWebUpdate((s) => s.snooze);
  if (!waiting || snoozed) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-md items-center gap-2 rounded-xl bg-ink p-3 text-on-ink shadow-lg"
    >
      <p className="flex-1 text-sm font-semibold">{t('install.webUpdate.text')}</p>
      <Button disabled={busy} onClick={() => apply?.()}>
        {t(busy ? 'install.webUpdate.busy' : 'install.webUpdate.now')}
      </Button>
      <Button className="bg-transparent! text-on-ink!" size="sm" onClick={snooze}>
        {t('install.later')}
      </Button>
    </div>
  );
}
