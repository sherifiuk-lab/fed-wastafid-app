import { Capacitor } from '@capacitor/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Post } from '@/api/posts';
import { toastError } from '@/components/ui/toast';

const DAY = 86_400_000;

/** Web: the browser saves it. App: the phone's own sheet, to keep it or send it somewhere. */
async function keepFile(url: string): Promise<void> {
  const path = /(?:members|admin)\/[0-9a-f-]{36}\.[a-z0-9]{2,4}$/.exec(url)?.[0];
  if (!Capacitor.isNativePlatform()) {
    const a = document.createElement('a');
    a.href = path ? `/api/media/file?path=${encodeURIComponent(path)}` : url;
    a.download = '';
    a.click();
    return;
  }
  const [{ Directory, Filesystem }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/share'),
  ]);
  const name = `khatra-${String(Date.now())}.${url.split('.').pop() ?? 'jpg'}`;
  // The newer plugin needs a new APK; this one is already in every installed app.
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  await Filesystem.downloadFile({ url, path: name, directory: Directory.Cache });
  const { uri } = await Filesystem.getUri({ path: name, directory: Directory.Cache });
  // Closing the sheet without choosing is not a failure.
  await Share.share({ files: [uri] }).catch(() => undefined);
}

/** On my own post that is about to be deleted: how long is left, and a button to keep its file. */
export function GoesSoon({ post }: { post: Post }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());
  const url = post.reel?.url ?? post.image;
  if (!post.goes_at || !url) return null;
  const days = Math.ceil((Date.parse(post.goes_at) - now) / DAY);
  return (
    <div className="mx-4 mt-2 mb-2 flex items-center gap-3 rounded-chip bg-gold-soft py-2 ps-3 pe-2 text-gold-ink">
      <p className="min-w-0 flex-1 text-[13px] leading-5 font-bold">
        {t(`khawater.goes.${days <= 1 ? 'soon' : days === 2 ? 'two' : 'days'}`, { n: days })}
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          keepFile(url)
            .catch(() => {
              toastError(t('khawater.goes.failed'));
            })
            .finally(() => {
              setBusy(false);
            });
        }}
        className="h-10 shrink-0 rounded-pill bg-gold px-4 text-sm font-bold text-on-gold disabled:opacity-60"
      >
        {t('khawater.goes.keep')}
      </button>
    </div>
  );
}
