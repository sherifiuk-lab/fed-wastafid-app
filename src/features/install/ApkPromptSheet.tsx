import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getLatestAndroidApp, megabytes } from '@/api/appRelease';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { refreshSite } from '@/lib/refreshSite';
import { isAndroidWeb, isIos, useInstall } from './installState';

/** The first suggestion comes this long after the site opens (owner's choice). */
export const APK_PROMPT_AFTER_MS = 60_000;
/** The second one, after the first was closed. */
export const APK_PROMPT_REPEAT_MS = 120_000;
/** Times per visit. The next visit starts again from zero. */
const SHOWS_PER_VISIT = 2;
const AFTER_DOWNLOAD_MS = 30 * 86_400_000;
/** iPhone: the install steps once a day (owner's choice), not twice per visit. */
const IPHONE_EVERY_MS = 86_400_000;
const KEY = 'fw-apk-prompt-until';

function quietUntil(): number {
  try {
    return Number(localStorage.getItem(KEY) ?? '0') || 0;
  } catch {
    return 0;
  }
}

function stayQuiet(ms: number): void {
  try {
    localStorage.setItem(KEY, String(Date.now() + ms));
  } catch {
    // storage blocked: it may ask again next visit
  }
}

/** Another sheet (sign-up, ad page…) is open: wait for it to close. */
const dialogOpen = () => Boolean(document.querySelector('[role="dialog"]'));

/**
 * Visitors who have not installed the app: every visit, twice (a minute after the site opens,
 * then 2 minutes after that one is closed); on iPhone, once a day. Android phones get the Android app (with
 * «ثبّت من الموقع» and «حدّث الموقع» under it); other browsers get the install steps.
 * Downloading the app keeps it away for 30 days; installing it, for good.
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
  const [iphone] = useState(() => isIos());
  const [quiet, setQuiet] = useState(() => quietUntil() >= Date.now());
  const eligible = available && !quiet && shown < (iphone ? 1 : SHOWS_PER_VISIT);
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
      shown === 0 ? APK_PROMPT_AFTER_MS : APK_PROMPT_REPEAT_MS,
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [eligible, due, shown]);

  // Once due, show it as soon as no other sheet is open (Android: only if an app is published).
  useEffect(() => {
    if (!due || !eligible || open || (android && !app.data)) return;
    const tryOpen = () => {
      if (helpOwned.current || dialogOpen() || quietUntil() >= Date.now()) return;
      if (android) {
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
          if (isIos()) stayQuiet(IPHONE_EVERY_MS);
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
            stayQuiet(AFTER_DOWNLOAD_MS);
            setQuiet(true);
            setOpen(false);
            setDue(false);
          }}
          className="relative inline-flex h-11 w-full items-center justify-center rounded-pill bg-ink px-5 text-base font-semibold text-on-ink hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          {t('install.apkButton', { size: megabytes(app.data.bytes) })}
        </a>
        <p className="text-sm text-sub">{t('install.apkStep2')}</p>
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
