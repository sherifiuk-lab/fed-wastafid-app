import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getLatestAndroidApp, megabytes } from '@/api/appRelease';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { isAndroidWeb } from './installState';

/** How long the site waits before suggesting the Android app (owner's choice). */
export const APK_PROMPT_AFTER_MS = 60_000;
const LATER_MS = 3 * 86_400_000;
const AFTER_DOWNLOAD_MS = 30 * 86_400_000;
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
 * Android phones' browsers: a minute after the site opens, suggest installing the Android
 * app from the site (notifications on the phone, faster). «بعدين» keeps it away for 3 days,
 * downloading for 30.
 */
export function ApkPromptSheet() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [due, setDue] = useState(false);
  // Decided once when the site opens.
  const [eligible] = useState(() => isAndroidWeb() && quietUntil() < Date.now());
  const app = useQuery({
    queryKey: ['android-app', 'latest'],
    queryFn: getLatestAndroidApp,
    enabled: eligible && due,
    staleTime: 10 * 60_000,
  });

  useEffect(() => {
    if (!eligible) return;
    const timer = window.setTimeout(() => {
      setDue(true);
    }, APK_PROMPT_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [eligible]);

  // Once due and an app is published, show it as soon as no other sheet is open.
  useEffect(() => {
    if (!due || !app.data || open) return;
    const tryOpen = () => {
      if (!dialogOpen() && quietUntil() < Date.now()) setOpen(true);
    };
    tryOpen();
    const timer = window.setInterval(tryOpen, 3000);
    return () => {
      window.clearInterval(timer);
    };
  }, [due, app.data, open]);

  const later = () => {
    stayQuiet(LATER_MS);
    setOpen(false);
    setDue(false);
  };

  if (!app.data) return null;
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && later()}
      title={t('install.promptTitle')}
      description={t('install.promptBody')}
    >
      <div className="flex flex-col gap-3 pb-2">
        <a
          href={app.data.url}
          download="fed-wastafid.apk"
          onClick={() => {
            stayQuiet(AFTER_DOWNLOAD_MS);
            setOpen(false);
            setDue(false);
          }}
          className="relative inline-flex h-11 w-full items-center justify-center rounded-pill bg-ink px-5 text-base font-semibold text-on-ink hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          {t('install.apkButton', { size: megabytes(app.data.bytes) })}
        </a>
        <p className="text-sm text-sub">{t('install.apkStep2')}</p>
        <Button size="lg" block onClick={later}>
          {t('update.later')}
        </Button>
      </div>
    </Sheet>
  );
}
