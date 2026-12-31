import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apkButtonText, getLatestAndroidApp } from '@/api/appRelease';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { refreshSite } from '@/lib/refreshSite';
import { isAndroidWeb, isStandalone, useInstall } from './installState';
import {
  APP_OFFER_AFTER_MS,
  DAY_MS,
  dialogOpen,
  markShown,
  quietUntil,
  shownThisOpening,
  stayQuiet,
} from './promptQuiet';

/** Browsers other than Android's: the install steps come this long after the site opens… */
export const STEPS_PROMPT_AFTER_MS = 60_000;
/** …and once more, after the first was closed. */
export const STEPS_PROMPT_REPEAT_MS = 120_000;
const AFTER_DOWNLOAD_MS = 30 * DAY_MS;
const KEY = 'fw-apk-prompt-until';
const SHOWN_KEY = 'fw-apk-prompt-shown';

/**
 * The app offer for people on the site. Android phones, in the browser or from the home screen:
 * the Android app, seconds after the site opens, once every opening; tapping the
 * download keeps it away for 30 days (the site can't see whether the app was installed). Other
 * browsers get the install steps, twice a visit; the Android app does not run there.
 */
export function ApkPromptSheet() {
  const { t } = useTranslation();
  const available = useInstall((s) => s.available);
  const canPrompt = useInstall((s) => Boolean(s.deferred));
  const promptBrowser = useInstall((s) => s.promptBrowser);
  const [open, setOpen] = useState(false);
  const [due, setDue] = useState(false);
  const [shown, setShown] = useState(0);
  // Decided once when the site opens.
  const [android] = useState(() => isAndroidWeb());
  const [quiet, setQuiet] = useState(
    () => quietUntil(KEY) >= Date.now() || (isAndroidWeb() && shownThisOpening(SHOWN_KEY)),
  );
  const eligible = (android || available) && !quiet && shown < (android ? 1 : 2);
  const helpOwned = useRef(false);
  const app = useQuery({
    queryKey: ['android-app', 'latest'],
    queryFn: getLatestAndroidApp,
    enabled: android && eligible && due,
    staleTime: 10 * 60_000,
  });

  useEffect(() => {
    if (!eligible || due) return;
    const timer = window.setTimeout(
      () => {
        setDue(true);
      },
      android ? APP_OFFER_AFTER_MS : shown === 0 ? STEPS_PROMPT_AFTER_MS : STEPS_PROMPT_REPEAT_MS,
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [android, eligible, due, shown]);

  // Once due, show it as soon as no other sheet is open (Android: only if an app is published).
  useEffect(() => {
    if (!due || !eligible || open || (android && !app.data)) return;
    const tryOpen = () => {
      if (helpOwned.current || dialogOpen() || quietUntil(KEY) >= Date.now()) return;
      if (android) {
        markShown(SHOWN_KEY);
        setOpen(true);
      } else {
        helpOwned.current = true;
        useInstall.getState().setHelpOpen(true);
      }
    };
    tryOpen();
    const timer = window.setInterval(tryOpen, 3000);
    return () => {
      window.clearInterval(timer);
    };
  }, [due, eligible, open, android, app.data]);

  // The install steps sheet (not Android) closed: that counts as one showing.
  useEffect(
    () =>
      useInstall.subscribe((s, prev) => {
        if (prev.helpOpen && !s.helpOpen && helpOwned.current) {
          helpOwned.current = false;
          setDue(false);
          setShown((n) => n + 1);
        }
      }),
    [],
  );

  const close = () => {
    setOpen(false);
    setDue(false);
    setShown((n) => n + 1);
  };

  if (!android || !app.data) return null;
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && close()}
      title={t('install.promptTitle')}
      description={t('install.promptBody')}
    >
      <div className="flex flex-col gap-3 pb-2">
        <a
          href={app.data.url}
          download="fed-wastafid.apk"
          onClick={() => {
            stayQuiet(KEY, AFTER_DOWNLOAD_MS);
            setQuiet(true);
            setOpen(false);
            setDue(false);
          }}
          className="relative inline-flex h-11 w-full items-center justify-center rounded-pill bg-primary px-5 text-base font-semibold text-on-primary hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          {apkButtonText(t, app.data.bytes)}
        </a>
        <p className="text-sm text-sub">{t('install.apkStep2')}</p>
        {isStandalone() ? null : (
          <Button
            size="lg"
            block
            onClick={() => {
              close();
              if (canPrompt) void promptBrowser();
              else useInstall.getState().setHelpOpen(true);
            }}
          >
            {t('install.fromSite')}
          </Button>
        )}
        <Button size="lg" block variant="ghost" onClick={() => void refreshSite()}>
          {t('install.refreshSite')}
        </Button>
        <Button size="lg" block variant="ghost" onClick={close}>
          {t('update.later')}
        </Button>
      </div>
    </Sheet>
  );
}
