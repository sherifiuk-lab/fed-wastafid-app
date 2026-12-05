import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getLatestAndroidApp, megabytes } from '@/api/appRelease';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { refreshSite } from '@/lib/refreshSite';
import { isAndroidWeb, isIos, useInstall } from './installState';

function Steps({ steps }: { steps: string[] }) {
  return (
    <ol className="flex flex-col gap-3">
      {steps.map((step, i) => (
        <li key={step} className="flex items-start gap-3">
          <span
            aria-hidden
            className="grid size-7 shrink-0 place-items-center rounded-full bg-chip text-sm font-bold"
          >
            {i + 1}
          </span>
          <span className="pt-0.5">{step}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * Install sheet. Android phones: the Android app from the site first (rontab.com/app.apk),
 * then the browser's own install. Other browsers: the manual "add to home screen" steps.
 */
export function InstallSheet() {
  const { t } = useTranslation();
  const open = useInstall((s) => s.helpOpen);
  const setOpen = useInstall((s) => s.setHelpOpen);
  const canPrompt = useInstall((s) => Boolean(s.deferred));
  const promptBrowser = useInstall((s) => s.promptBrowser);
  const android = isAndroidWeb();
  const apk = useQuery({
    queryKey: ['android-app', 'latest'],
    queryFn: getLatestAndroidApp,
    enabled: open && android,
    staleTime: 10 * 60_000,
  });
  const app = android ? apk.data : null;
  const browserSteps = isIos()
    ? [t('install.iosStep1'), t('install.iosStep2'), t('install.iosStep3')]
    : [t('install.otherStep1'), t('install.otherStep2')];

  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={t('install.title')}
      description={t('install.description')}
    >
      {app ? (
        <div className="mb-5 flex flex-col gap-3">
          <a
            href={app.url}
            download="fed-wastafid.apk"
            className="relative inline-flex h-11 w-full items-center justify-center rounded-pill bg-ink px-5 text-base font-semibold text-on-ink hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {t('install.apkButton', { size: megabytes(app.bytes) })}
          </a>
          <Steps steps={[t('install.apkStep1'), t('install.apkStep2')]} />
          <p className="mt-2 text-sm font-semibold text-sub">{t('install.orBrowser')}</p>
        </div>
      ) : null}
      {android && canPrompt ? (
        <Button
          block
          onClick={() => {
            setOpen(false);
            void promptBrowser();
          }}
        >
          {t('install.browserButton')}
        </Button>
      ) : (
        <Steps steps={browserSteps} />
      )}
      {isIos() ? <p className="mt-3 text-sm text-sub">{t('install.iosSafariOnly')}</p> : null}
      <Button
        variant={app ? 'secondary' : 'primary'}
        block
        className="mt-5"
        onClick={() => setOpen(false)}
      >
        {t('install.done')}
      </Button>
      <Button variant="ghost" block className="mt-2" onClick={() => void refreshSite()}>
        {t('install.refreshSite')}
      </Button>
    </Sheet>
  );
}
