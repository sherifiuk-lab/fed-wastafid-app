import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLinkInfo } from '@/api/links';
import { PlayIcon } from '@/components/icons';
import { cn } from '@/components/ui/cn';
import { useOnScreen } from '@/features/home/listPlayer';
import { youTubeThumb } from '@/lib/ads';
import { isTallLink, videoPlayer, videoSite } from '@/lib/videoLink';
import { openExternal } from '@/lib/whatsapp';
import { holdFeed } from './feed/videos';
import { holdRadio } from './radio/player';

const DOT = { tiktok: '#111111', youtube: '#ff0000', facebook: '#1877f2', instagram: '#d62976' };

/**
 * A video shared from TikTok, YouTube, Facebook or Instagram. First its picture; a tap loads the
 * site's own player in its place, which goes away again once it is scrolled off the screen. A
 * video that may not be shown here is a card that opens it on its site.
 */
export function LinkVideo({
  link,
  small = false,
  onRemove,
}: {
  link: string;
  /** In the writing box: an upright video leaves room for its name. */
  small?: boolean;
  onRemove?: () => void;
}) {
  const { t } = useTranslation();
  const frame = useRef<HTMLDivElement>(null);
  const near = useOnScreen(frame, 0.01);
  const [asked, setAsked] = useState(false);
  if (near && !asked) setAsked(true);
  const info = useLinkInfo(link, asked).data;
  const url = info?.url ?? link;
  const [width, setWidth] = useState(0);
  const [badThumb, setBadThumb] = useState(false);
  // Scrolled off the screen: the player goes, and its sound with it.
  const [wasNear, setWasNear] = useState(near);
  if (wasNear !== near) {
    setWasNear(near);
    if (!near) setWidth(0);
  }
  const playing = width > 0;
  useEffect(() => {
    if (!playing) return;
    const feed = holdFeed();
    const radio = holdRadio();
    return () => {
      feed();
      radio();
    };
  }, [playing]);

  const site = videoSite(url);
  if (!site) return null;
  const name = t(`home.ads.link.${site}`);
  const here = info?.playable !== false && videoPlayer(url, 390) !== null;
  const player = playing && here ? videoPlayer(url, width) : null;
  const thumb = badThumb ? '' : info?.thumb || youTubeThumb(url) || '';
  const title = info?.title ?? '';

  return (
    <div>
      <div
        ref={frame}
        className={cn(
          'relative w-full overflow-hidden bg-[radial-gradient(circle_at_50%_40%,var(--color-photo-a),var(--color-photo-b)_75%)]',
          !here
            ? 'h-40'
            : isTallLink(url)
              ? small || !(player || thumb)
                ? 'h-72'
                : 'h-[min(68dvh,620px)]'
              : 'aspect-video',
        )}
      >
        {player ? (
          <iframe
            title={t('home.ads.videoTitle', {
              site: name,
              title: title || t('khawater.link.video'),
            })}
            src={player}
            allow="autoplay; encrypted-media; picture-in-picture; clipboard-write; web-share; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 size-full border-0 bg-black"
          />
        ) : (
          <button
            type="button"
            aria-label={t(here ? 'khawater.link.play' : 'khawater.link.openOn', { site: name })}
            onClick={() => {
              if (here) setWidth(frame.current?.clientWidth ?? 390);
              else openExternal(url);
            }}
            className="absolute inset-0 grid place-items-center focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
          >
            {thumb ? (
              <img
                src={thumb}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => {
                  setBadThumb(true);
                }}
                className="absolute inset-0 size-full object-cover"
              />
            ) : null}
            {here ? (
              <span className="relative grid size-16 place-items-center rounded-full bg-black/65 text-white">
                <PlayIcon size={30} />
              </span>
            ) : (
              <span className="relative mx-6 rounded-2xl bg-black/70 px-4 py-3 text-center text-sm leading-relaxed font-bold text-white">
                🔒 {t('khawater.link.notHere', { site: name })}
              </span>
            )}
            <span className="absolute start-3 bottom-3 flex items-center gap-1.5 rounded-pill bg-black/70 px-3 py-1 fs-13 font-bold text-white">
              <span
                aria-hidden
                className="size-2.5 rounded-full ring-1 ring-white/50"
                style={{ background: DOT[site] }}
              />
              {name}
            </span>
          </button>
        )}
        {onRemove ? (
          <button
            type="button"
            aria-label={t('khawater.link.remove')}
            onClick={onRemove}
            className="absolute end-3 top-3 grid size-9 place-items-center rounded-full bg-black/65 text-xl text-white"
          >
            <span aria-hidden>×</span>
          </button>
        ) : null}
      </div>
      <div className="flex items-center gap-3 px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <p dir="auto" className="truncate fs-15 font-bold">
            {title || t('khawater.link.from', { site: name })}
          </p>
          {info?.by ? (
            <p className="truncate fs-13 text-sub">
              {t('khawater.link.by')} <bdi>{info.by}</bdi>
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => {
            openExternal(url);
          }}
          className="h-9 shrink-0 rounded-pill border border-line px-3 fs-13 font-bold hover:bg-chip"
        >
          {t('khawater.link.original')} <span aria-hidden>↗</span>
        </button>
      </div>
    </div>
  );
}
