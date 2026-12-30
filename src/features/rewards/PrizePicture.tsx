import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Prize } from '@/api/draws';
import { Button } from '@/components/ui/Button';
import { PhotoViewer } from '@/components/ui/PhotoViewer';
import { toast, toastError } from '@/components/ui/toast';
import { saveFile, shareFile, type Saved } from '@/lib/saveFile';
import { renderCertificate } from './certificate';
import { formatDate } from './format';

/** The winner's picture of the prize: shown right away, big with a tap, to save or to send. */
export function PrizePicture({ prize }: { prize: Prize }) {
  const { t } = useTranslation();
  const [picture, setPicture] = useState<{ blob: Blob; url: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [big, setBig] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    let url = '';
    renderCertificate(t, prize, formatDate(prize.drawnAt ?? new Date().toISOString()))
      .then((blob) => {
        if (!live) return;
        url = URL.createObjectURL(blob);
        setPicture({ blob, url });
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [t, prize]);

  if (failed) return <p className="text-sm text-danger">{t('rewards.prize.pictureFailed')}</p>;

  const keep = async (how: (blob: Blob, name: string) => Promise<Saved>) => {
    if (!picture) return;
    setBusy(true);
    try {
      if ((await how(picture.blob, t('rewards.prize.card.fileName'))) === 'saved')
        toast(t('rewards.prize.certificateSaved'));
    } catch {
      toastError(t('rewards.prize.pictureNotSaved'));
    } finally {
      setBusy(false);
    }
  };
  const name = t('rewards.prize.picture');
  return (
    <section aria-label={name} className="flex flex-col gap-3">
      <button
        type="button"
        aria-label={t('rewards.prize.pictureOpen')}
        disabled={!picture}
        onClick={() => {
          setBig(true);
        }}
        className="mx-auto block aspect-[4/5] w-full max-w-[260px] overflow-hidden rounded-sheet bg-chip"
      >
        {picture ? <img src={picture.url} alt={prize.title} className="size-full" /> : null}
      </button>
      <div className="flex gap-2">
        <Button
          variant="primary"
          className="flex-1"
          disabled={busy || !picture}
          onClick={() => void keep(saveFile)}
        >
          {t('rewards.prize.certificate')}
        </Button>
        <Button className="flex-1" disabled={busy || !picture} onClick={() => void keep(shareFile)}>
          {t('rewards.prize.pictureShare')}
        </Button>
      </div>
      {picture ? (
        <PhotoViewer src={picture.url} name={prize.title} open={big} onOpenChange={setBig} whole />
      ) : null}
    </section>
  );
}
