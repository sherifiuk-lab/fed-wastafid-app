import { useTranslation } from 'react-i18next';
import { ExternalLinkButton } from '@/components/ExternalLinkButton';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { AdTile } from '@/features/home/AdTile';
import { adKind, youTubeThumb } from '@/lib/ads';
import { openExternal } from '@/lib/whatsapp';

export interface AdPreview {
  url: string;
  mediaType: string;
  title: string;
  description: string;
  link: string;
}

/**
 * «معاينة»: the ad as the members will see it: in the 16:9 home frame (a video plays with
 * controls) and as a card. Nothing is published; the admin uses it before «وافق وانشر».
 */
export function AdPreviewSheet({
  preview,
  onClose,
}: {
  preview: AdPreview | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const kind = preview ? adKind({ url: preview.url, mediaType: preview.mediaType }) : 'image';
  const thumb = preview ? youTubeThumb(preview.url) : null;
  return (
    <Sheet
      open={preview !== null}
      onOpenChange={(o) => !o && onClose()}
      title={t('advertiser.preview.title')}
      description={t('advertiser.preview.hint')}
    >
      {preview ? (
        <div className="flex flex-col gap-4 pb-2">
          <div className="relative aspect-video overflow-hidden rounded-chip bg-black">
            {kind === 'video' ? (
              <video
                src={preview.url}
                controls
                playsInline
                preload="metadata"
                className="size-full object-contain"
              />
            ) : kind === 'image' ? (
              <img src={preview.url} alt={preview.title} className="size-full object-cover" />
            ) : (
              <button
                type="button"
                onClick={() => openExternal(preview.url)}
                className="grid size-full place-items-center text-white"
              >
                {thumb ? (
                  <img
                    src={thumb}
                    alt=""
                    className="absolute inset-0 size-full object-cover opacity-70"
                  />
                ) : null}
                <span className="relative rounded-pill bg-black/70 px-4 py-2 font-semibold">
                  ▶ {t('advertiser.preview.openVideo')}
                </span>
              </button>
            )}
          </div>
          <div className="flex flex-col gap-1">
            <p className="font-bold">{preview.title || t('home.share.untitled')}</p>
            {preview.description ? (
              <p className="text-sm whitespace-pre-line text-sub">{preview.description}</p>
            ) : null}
            {preview.link ? (
              <div className="pt-1">
                <ExternalLinkButton url={preview.link} />
              </div>
            ) : null}
          </div>
          <div>
            <p className="mb-1.5 text-sm font-semibold text-sub">{t('advertiser.preview.card')}</p>
            <div className="w-1/2">
              <AdTile
                ad={{
                  id: 'preview',
                  url: preview.url,
                  media_type: kind === 'video' ? 'video' : 'image',
                  title: preview.title || t('home.share.untitled'),
                  description: preview.description,
                  link: preview.link,
                  views: 0,
                }}
              />
            </div>
          </div>
          <Button size="lg" block onClick={onClose}>
            {t('install.done')}
          </Button>
        </div>
      ) : null}
    </Sheet>
  );
}
