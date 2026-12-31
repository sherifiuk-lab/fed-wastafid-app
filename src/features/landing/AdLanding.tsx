import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Ad } from '@/api/home';
import { Button } from '@/components/ui/Button';
import { promptForAccount } from '@/features/auth/promptForAccount';
import { useAds } from '@/features/home/queries';
import { LinkCard } from '@/features/home/AdSlideParts';
import { adKind, adTarget, linkKind, socialEmbed, youTubeEmbedSrc } from '@/lib/ads';
import { useSession } from '@/state/session';

function AdMedia({ ad }: { ad: Ad }) {
  const { t } = useTranslation();
  const kind = adKind(ad);
  const title = ad.title.trim() || t('home.share.untitled');
  if (kind === 'video') {
    return (
      <video
        src={ad.url}
        controls
        muted
        autoPlay
        playsInline
        aria-label={title}
        className="size-full bg-black object-contain"
      />
    );
  }
  if (kind === 'youtube') {
    return (
      <iframe
        title={t('home.ads.youtubeTitle', { title })}
        src={youTubeEmbedSrc(ad.url) ?? ''}
        allow="autoplay; encrypted-media; picture-in-picture"
        allowFullScreen
        className="size-full border-0"
      />
    );
  }
  const embed = kind === 'embed' ? socialEmbed(ad.url) : null;
  if (embed) {
    return (
      <iframe
        title={t('home.ads.videoTitle', { site: t(`home.ads.link.${embed.platform}`), title })}
        src={embed.src}
        allow="autoplay; encrypted-media; picture-in-picture; clipboard-write; web-share; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className="size-full border-0 bg-black"
      />
    );
  }
  if (kind === 'link') return <LinkCard url={ad.url} title={ad.title.trim()} />;
  return (
    <img src={ad.url} alt={t('landing.media', { title })} className="size-full object-cover" />
  );
}

/**
 * Page shown to someone who opened a member's ad link `?r=…&ad=…` (HANDOFF §3.3).
 * Expired or unknown ads skip straight to the normal start.
 */
export function AdLanding() {
  const { t } = useTranslation();
  const adId = useSession((s) => s.launch.adId);
  const refName = useSession((s) => s.launch.refName);
  const signedIn = useSession((s) => Boolean(s.account));
  const openAuth = useSession((s) => s.openAuth);
  const ads = useAds();
  const [dismissed, setDismissed] = useState(false);
  const ad = adId ? ads.data?.find((a) => a.id === adId) : undefined;
  const missing = Boolean(adId) && ads.isSuccess && !ad;

  // Expired or unknown ad: nothing to show, continue as a normal first launch (once).
  const handledMissing = useRef(false);
  useEffect(() => {
    if (!missing || handledMissing.current) return;
    handledMissing.current = true;
    void promptForAccount({ afterLanding: true });
  }, [missing]);

  if (!adId || dismissed || !ad) return null;

  const close = () => {
    setDismissed(true);
    void promptForAccount({ afterLanding: true });
  };
  const join = () => {
    setDismissed(true);
    if (!signedIn) openAuth({ mode: 'signup' });
  };
  const link = adTarget(ad);

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)?.focus();
          }}
          className="fw-fade-in fixed inset-0 z-50 flex flex-col overflow-y-auto bg-surface text-ink outline-none"
        >
          <div className="sticky top-0 z-10 flex h-14 shrink-0 items-center justify-between fw-safe bg-top ps-4 pe-2 pt-[env(safe-area-inset-top)] text-on-top">
            <span className="text-lg font-bold">
              {t('app.name')} <span aria-hidden>✓</span>
            </span>
            <Dialog.Close
              aria-label={t('common.close')}
              className="relative grid size-9 place-items-center rounded-full bg-top-chip text-xl after:absolute after:-inset-1 after:content-['']"
            >
              <span aria-hidden>×</span>
            </Dialog.Close>
          </div>

          <div className="mx-auto w-full max-w-2xl flex-1">
            <div className="aspect-video w-full overflow-hidden bg-black">
              <AdMedia ad={ad} />
            </div>
            <div className="flex flex-col gap-3 ps-4 pe-4 pt-4 pb-6">
              <p className="self-start rounded-pill bg-gold-soft px-3 py-1 text-sm font-semibold text-gold-ink">
                {refName ? t('landing.fromName', { name: refName }) : t('landing.fromFriend')}
              </p>
              <Dialog.Title className="text-xl font-bold">
                {ad.title.trim() || t('home.share.untitled')}
              </Dialog.Title>
              {ad.description.trim() ? (
                <p className="text-base leading-relaxed whitespace-pre-line">{ad.description}</p>
              ) : null}
              {link ? (
                <a
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="relative inline-flex h-9 items-center self-start rounded-pill bg-chip px-4 text-sm font-semibold hover:bg-chip-hover after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']"
                >
                  {t(`home.ads.link.${linkKind(link)}`)}
                </a>
              ) : null}
            </div>
          </div>

          <div className="sticky bottom-0 mx-auto w-full max-w-2xl border-t border-line bg-surface ps-4 pe-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
            <Button variant="primary" size="lg" block onClick={join}>
              {signedIn ? t('landing.continue') : t('landing.join')}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
