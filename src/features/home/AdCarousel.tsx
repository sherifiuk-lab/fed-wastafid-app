import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Ad } from '@/api/home';
import { EyeIcon, PlayIcon, SoundOffIcon, SoundOnIcon, WhatsAppIcon } from '@/components/icons';
import { LINK_COLORS } from './linkColors';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import {
  adKind,
  adTarget,
  linkKind,
  safeLink,
  socialEmbed,
  youTubeEmbedSrc,
  youTubeThumb,
} from '@/lib/ads';
import { Avatar } from '@/components/ui/Avatar';
import { formatCompact } from '@/lib/format';
import { recordAdView } from '@/api/advertisers';
import { useWatchingAd } from '@/features/levels/adWatch';
import { AD_VIDEO_ATTR, useAdSound } from './adSound';
import { useListPlayer } from './listPlayer';

/** Images advance after 8 s (HANDOFF §3.2). */
export const IMAGE_MS = 8000;
/** Video links (YouTube, Facebook, TikTok, Instagram) that haven't started: 7 s (owner's choice). */
export const LINK_MS = 7000;
/** An ad counts as viewed after this long on screen. */
const VIEW_AFTER_MS = 2000;
/** After the user touches the strip, auto-advance resumes once they leave it alone. */
const RESUME_AFTER_TOUCH_MS = 6000;

const YT_ORIGIN = /^https:\/\/www\.youtube(-nocookie)?\.com$/;

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface SlideProps {
  ad: Ad;
  index: number;
  count: number;
  current: boolean;
  /** Current or next to it: its player may load. Others show a still picture. */
  near: boolean;
  /** The copy at either end of the strip that makes it endless (hidden from screen readers). */
  clone?: boolean;
  /** Auto-advance timer running (more than one ad, nothing holding the strip). */
  running: boolean;
  /** The strip is on screen (and the app in front): the current video may play. */
  playing: boolean;
  /** Everyone's views of this ad (live). */
  views: number;
  /** Image/YouTube timer progress is drawn by CSS; videos report their own progress. */
  onVideoEnded: () => void;
  /** The member started a YouTube/Facebook/TikTok/Instagram player: stay on this ad. */
  onEngage: () => void;
  onYouTubeEnded: () => void;
  onSendToTree: (ad: Ad) => void;
  onShareStatus: (ad: Ad) => void;
}

/** Who published the ad (photo, name, governorate) and how many times it was seen. */
function AdvertiserLine({ ad, views }: { ad: Ad; views: number }) {
  const { t } = useTranslation();
  const who = ad.advertiser;
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm text-sub">
      {who ? (
        <Avatar name={who.name} seed={who.name} src={who.avatar || undefined} size={24} />
      ) : (
        <img src="icon-192.png" alt="" width={24} height={24} className="size-6 rounded-full" />
      )}
      <span className="min-w-0 truncate">
        {who?.id ? (
          <Link
            to={`/advertiser/${who.id}`}
            className="font-semibold text-ink underline-offset-2 hover:underline"
          >
            {who.name}
          </Link>
        ) : (
          <span className="font-semibold text-ink">{who ? who.name : t('app.name')}</span>
        )}
        {who?.governorate ? ` · ${who.governorate}` : ''}
      </span>
      <span
        className="ms-auto inline-flex shrink-0 items-center gap-1 tabular-nums"
        aria-label={t('home.ads.viewsLabel', { count: views })}
      >
        <EyeIcon aria-hidden />
        {t('home.ads.views', { formatted: formatCompact(views) })}
      </span>
    </div>
  );
}

/** One line; «المزيد» opens the rest (and «أقل» closes it). */
function Description({ text }: { text: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const measure = useCallback((el: HTMLParagraphElement | null) => {
    if (el) setLong(el.scrollWidth > el.clientWidth + 1 || /\n/.test(el.textContent));
  }, []);
  const body = text.trim();
  if (!body) return null;
  return (
    <div className="flex items-baseline gap-1 text-sm text-sub">
      <p
        ref={open ? undefined : measure}
        className={open ? 'min-w-0 flex-1 whitespace-pre-line' : 'min-w-0 flex-1 truncate'}
      >
        {open ? body : body.replace(/\s*\n+\s*/g, ' ')}
      </p>
      {long || open ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            setOpen((o) => !o);
          }}
          className="relative shrink-0 font-semibold text-ink after:absolute after:-inset-2 after:content-['']"
        >
          {open ? t('home.ads.less') : t('home.ads.more')}
        </button>
      ) : null}
    </div>
  );
}

/** A social page we can't play here (or a picture that didn't load): a card that opens it. */
export function LinkCard({
  url,
  title,
  image = null,
}: {
  url: string;
  title: string;
  /** Still picture behind the card (a YouTube video that can't play here). */
  image?: string | null;
}) {
  const { t } = useTranslation();
  const target = safeLink(url);
  const site = t(`home.ads.link.${linkKind(url)}`);
  const body = (
    <span className="relative flex max-w-[85%] flex-col items-center gap-3 text-center text-white">
      <span className="line-clamp-2 text-lg font-bold">
        {title || t('home.ads.linkCard', { site })}
      </span>
      {target ? (
        <span className="rounded-pill bg-white px-4 py-2 text-sm font-semibold text-ink">
          {t('home.ads.openOn', { site })}
        </span>
      ) : null}
    </span>
  );
  const box =
    'relative grid size-full place-items-center bg-gradient-to-br from-neutral-800 to-black';
  const inside = (
    <>
      {image ? (
        <img
          src={image}
          alt=""
          loading="lazy"
          className="absolute inset-0 size-full object-cover opacity-40"
        />
      ) : null}
      {body}
    </>
  );
  return target ? (
    <a href={target} target="_blank" rel="noopener noreferrer" className={box}>
      {inside}
    </a>
  ) : (
    <div className={box}>{inside}</div>
  );
}

/** Still picture shown instead of a player while the slide is far from the current one. */
function Poster({ ad, title }: { ad: Ad; title: string }) {
  const thumb = youTubeThumb(ad.url);
  return thumb ? (
    <img src={thumb} alt="" className="size-full object-cover" loading="lazy" />
  ) : (
    <LinkCard url={ad.url} title={title} />
  );
}

function Slide({
  ad,
  index,
  count,
  current,
  near,
  clone = false,
  running,
  playing,
  views,
  onVideoEnded,
  onEngage,
  onYouTubeEnded,
  onSendToTree,
  onShareStatus,
}: SlideProps) {
  const { t } = useTranslation();
  const kind = adKind(ad);
  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [videoProgress, setVideoProgress] = useState(0);
  const link = adTarget(ad);
  const ytSrc = kind === 'youtube' ? youTubeEmbedSrc(ad.url) : null;
  const embed = kind === 'embed' ? socialEmbed(ad.url) : null;
  const [imageFailed, setImageFailed] = useState(false);

  const muted = useAdSound((st) => st.muted);
  const setMuted = useAdSound((st) => st.setMuted);
  // Tapping the video pauses it (and tapping again plays it): the member's choice.
  const [userPaused, setUserPaused] = useState(false);
  // Autoplay can be refused (iPhone Low Power Mode, data saver): then a play button shows.
  const [needsTap, setNeedsTap] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const [buffering, setBuffering] = useState(false);
  // Facebook/TikTok/Instagram players have no "stop" we can call: reload them on leaving.
  const [frameKey, setFrameKey] = useState(0);
  const [touchedFrame, setTouchedFrame] = useState(false);

  const play = useCallback(() => {
    const v = video.current;
    if (!v) return;
    v.muted = useAdSound.getState().muted;
    v.play().then(
      () => {
        setNeedsTap(false);
      },
      (e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        // Sound not allowed yet: play silently instead, the first tap turns sound on.
        if (!v.muted) {
          v.muted = true;
          v.play().catch(() => {
            setNeedsTap(true);
          });
          return;
        }
        setNeedsTap(true);
      },
    );
  }, []);

  // Only the current slide plays, while the strip is on screen and the member hasn't paused it.
  useEffect(() => {
    const v = video.current;
    if (!v || clone) return;
    if (current && playing && !userPaused) play();
    else v.pause();
  }, [current, playing, userPaused, play, clone]);

  useEffect(() => {
    if (video.current) video.current.muted = muted;
  }, [muted]);

  // «مستواك»: seconds with this ad on screen count as ad time.
  useWatchingAd(ad.id, current && playing && !clone);

  // A view = the ad stayed on screen for 2 s; every time it comes back counts again (owner's choice).
  useEffect(() => {
    if (!current || !playing || clone) return;
    const timer = window.setTimeout(() => {
      void recordAdView(ad.id).catch(() => undefined);
    }, VIEW_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [current, playing, ad.id, clone]);

  // A slide that goes off screen starts again unpaused next time (state adjusted during render).
  const [wasCurrent, setWasCurrent] = useState(current);
  if (wasCurrent !== current) {
    setWasCurrent(current);
    if (!current) {
      setUserPaused(false);
      if (embed && touchedFrame) {
        setTouchedFrame(false);
        setFrameKey((k) => k + 1);
      }
    }
  }

  const togglePlay = () => {
    const v = video.current;
    if (!v) return;
    if (needsTap || v.paused) {
      setUserPaused(false);
      play(); // inside the tap: allowed even where autoplay is blocked
    } else {
      setUserPaused(true);
      v.pause();
    }
  };

  useEffect(() => {
    if (current) return;
    if (video.current) video.current.currentTime = 0;
  }, [current]);

  // Tapping inside a player moves the focus into its frame: the member is watching it.
  useEffect(() => {
    if (!current || clone || !(ytSrc || embed)) return;
    const onBlur = () => {
      window.setTimeout(() => {
        if (frame.current && document.activeElement === frame.current) {
          setTouchedFrame(true);
          onEngage();
        }
      }, 0);
    };
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
    };
  }, [current, clone, ytSrc, embed, onEngage]);

  // YouTube and TikTok players are driven with postMessage (no extra scripts): they start by
  // themselves on the current slide and stop on the others. Facebook starts with ?autoplay.
  const tiktok = embed?.platform === 'tiktok';
  const driven = !clone && Boolean(ytSrc ?? tiktok);
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  // The owner turned off playing on other sites, or the video is gone: show a card instead.
  const [playerFailed, setPlayerFailed] = useState(false);
  const send = useCallback(
    (message: Record<string, unknown>) => {
      frame.current?.contentWindow?.postMessage(
        ytSrc ? JSON.stringify(message) : { ...message, 'x-tiktok-player': true },
        '*',
      );
    },
    [ytSrc],
  );

  // YouTube only talks after it is told someone listens; ask until it answers.
  useEffect(() => {
    if (!ytSrc || !driven || !frameLoaded || playerReady) return;
    let tries = 0;
    const ask = () => {
      send({ event: 'listening', id: ad.id, channel: 'widget' });
      tries += 1;
      if (tries >= 10) window.clearInterval(timer);
    };
    ask();
    const timer = window.setInterval(ask, 500);
    return () => {
      window.clearInterval(timer);
    };
  }, [ytSrc, driven, frameLoaded, playerReady, send, ad.id]);

  useEffect(() => {
    if (!driven || !playerReady) return;
    const on = current && playing;
    if (ytSrc) {
      if (on) {
        send({ event: 'command', func: muted ? 'mute' : 'unMute', args: '' });
        send({ event: 'command', func: 'playVideo', args: '' });
      } else {
        send({ event: 'command', func: 'pauseVideo', args: '' });
      }
    } else if (on) {
      send({ type: muted ? 'mute' : 'unMute' });
      send({ type: 'play' });
    } else {
      send({ type: 'pause' });
    }
  }, [driven, playerReady, current, playing, muted, ytSrc, send]);

  // Player events: playing → stay on this ad until it ends; ended → next ad.
  useEffect(() => {
    if (!driven) return;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      if (ytSrc ? !YT_ORIGIN.test(e.origin) : e.origin !== 'https://www.tiktok.com') return;
      let data: unknown = e.data;
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (!data || typeof data !== 'object') return;
      const d = data as { event?: string; info?: unknown; type?: string; value?: unknown };
      let state: unknown;
      if (ytSrc) {
        if (d.event === 'onReady' || d.event === 'initialDelivery') setPlayerReady(true);
        if (d.event === 'onError') setPlayerFailed(true);
        state =
          d.event === 'onStateChange'
            ? d.info
            : (d.info as { playerState?: unknown } | null | undefined)?.playerState;
      } else {
        if (d.type === 'onPlayerReady') setPlayerReady(true);
        if (d.type === 'onError') setPlayerFailed(true);
        if (d.type === 'onStateChange') state = d.value;
      }
      if (!current) return;
      if (state === 1) onEngage();
      else if (state === 0) onYouTubeEnded();
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
    };
  }, [driven, ytSrc, current, onEngage, onYouTubeEnded]);

  const frameLoad = () => {
    setPlayerReady(false);
    setFrameLoaded(true);
  };

  const title = ad.title.trim();
  const site = t(`home.ads.link.${linkKind(ad.url)}`);
  const frameTitle =
    kind === 'youtube'
      ? t('home.ads.youtubeTitle', { title: title || t('home.share.untitled') })
      : t('home.ads.videoTitle', { site, title: title || t('home.share.untitled') });

  let media: ReactNode;
  if (kind === 'link' || (kind === 'image' && imageFailed)) {
    media = <LinkCard url={kind === 'link' ? ad.url : (link ?? ad.url)} title={title} />;
  } else if (kind === 'image') {
    const img = (
      <img
        src={ad.url}
        alt={clone ? '' : title}
        className="size-full object-cover"
        loading={index === 0 ? 'eager' : 'lazy'}
        onError={() => {
          setImageFailed(true);
        }}
      />
    );
    media =
      link && !clone ? (
        <a href={link} target="_blank" rel="noopener noreferrer" className="block size-full">
          {img}
        </a>
      ) : (
        img
      );
  } else if (kind === 'video' && clone) {
    // Seen only for a moment while the strip wraps around: a dark frame, nothing downloaded.
    media = <div className="size-full bg-black" />;
  } else if (kind === 'video') {
    media = (
      <>
        <video
          ref={video}
          src={ad.url}
          {...{ [AD_VIDEO_ATTR]: '' }}
          muted
          playsInline
          // Downloaded only once it is the ad on screen (strip visible, app in front).
          preload={current && playing ? 'auto' : 'none'}
          loop={count === 1}
          aria-label={title}
          className="size-full object-contain"
          onEnded={onVideoEnded}
          onWaiting={() => {
            setBuffering(true);
          }}
          onPlaying={() => {
            setNeedsTap(false);
            setBuffering(false);
          }}
          onCanPlay={() => {
            setBuffering(false);
          }}
          onError={() => {
            setUnsupported(true);
            setBuffering(false);
          }}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            if (v.duration) setVideoProgress((v.currentTime / v.duration) * 100);
          }}
        />
        {unsupported ? (
          <p className="absolute inset-x-0 bottom-3 mx-auto w-fit rounded-pill bg-black/70 px-3 py-1.5 text-sm text-white">
            {t('home.ads.videoUnsupported')}
          </p>
        ) : (
          <>
            {/* The whole picture is the play/pause control. */}
            <button
              type="button"
              aria-label={
                needsTap || userPaused ? t('home.ads.playVideo') : t('home.ads.pauseVideo')
              }
              onClick={togglePlay}
              className="absolute inset-0 grid place-items-center focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
            >
              {needsTap || userPaused ? (
                <span className="grid size-16 place-items-center rounded-full bg-black/60 text-white">
                  <PlayIcon size={30} />
                </span>
              ) : buffering && current ? (
                <span
                  aria-hidden
                  className="size-10 animate-spin rounded-full border-4 border-white/30 border-t-white"
                />
              ) : null}
            </button>
            <button
              type="button"
              aria-label={muted ? t('home.ads.soundOn') : t('home.ads.soundOff')}
              aria-pressed={!muted}
              onClick={() => {
                setMuted(!muted);
              }}
              className="absolute bottom-3 start-2.5 grid size-9 place-items-center rounded-full bg-black/60 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white after:absolute after:-inset-1 after:content-['']"
            >
              {muted ? <SoundOffIcon /> : <SoundOnIcon />}
            </button>
          </>
        )}
      </>
    );
  } else if (playerFailed) {
    media = <LinkCard url={ad.url} title={title} image={youTubeThumb(ad.url)} />;
  } else if (clone || !near) {
    media = <Poster ad={ad} title={title} />;
  } else if (ytSrc) {
    media = (
      <iframe
        ref={frame}
        title={frameTitle}
        src={`${ytSrc}&origin=${encodeURIComponent(window.location.origin)}`}
        allow="autoplay; encrypted-media; picture-in-picture"
        allowFullScreen
        onLoad={frameLoad}
        className="size-full border-0"
      />
    );
  } else if (embed) {
    media = (
      <iframe
        key={frameKey}
        ref={frame}
        title={frameTitle}
        src={
          embed.platform === 'facebook' && current && playing
            ? `${embed.src}&autoplay=true`
            : embed.src
        }
        onLoad={frameLoad}
        allow="autoplay; encrypted-media; picture-in-picture; clipboard-write; web-share; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className="size-full border-0 bg-black"
      />
    );
  }

  const timed = kind !== 'video';

  return (
    <article
      aria-roledescription={clone ? undefined : 'slide'}
      aria-label={clone ? undefined : t('home.ads.slide', { index: index + 1, count })}
      aria-hidden={clone ? true : undefined}
      inert={clone}
      data-clone={clone ? '' : undefined}
      className="w-full shrink-0 snap-center snap-always"
    >
      <div className="relative aspect-video overflow-hidden bg-black">
        {media}
        <span className="pointer-events-none absolute top-2.5 end-2.5 rounded bg-black/60 px-1.5 py-0.5 text-xs font-semibold text-white">
          {t('home.ads.badge')}
        </span>
        {/* Red progress line (live colour). */}
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] bg-white/25">
          {kind === 'video' ? (
            <div
              className="h-full bg-live"
              style={{ width: `${String(current ? videoProgress : 0)}%` }}
            />
          ) : current && timed ? (
            <div
              key={`${ad.id}-${String(index)}`}
              className="fw-ad-progress h-full bg-live"
              style={{
                animationPlayState: running ? 'running' : 'paused',
                animationDuration: `${String(kind === 'image' ? IMAGE_MS : LINK_MS)}ms`,
              }}
            />
          ) : null}
        </div>
      </div>

      {clone ? (
        // Same height as the real slide so the jump back is invisible; no controls.
        <div className="flex flex-col gap-2 ps-4 pe-4 pt-3">
          {title ? <p className="truncate text-base font-bold">{title}</p> : null}
          <div className="h-6" />
          {ad.description.trim() ? <div className="h-5" /> : null}
          <div className="h-10" />
        </div>
      ) : (
        <div className="flex flex-col gap-2 ps-4 pe-4 pt-3">
          {title ? <h3 className="truncate text-base font-bold">{title}</h3> : null}
          <AdvertiserLine ad={ad} views={views} />
          <Description text={ad.description} />
          <div className="-ms-1 flex gap-2 overflow-x-auto ps-1 pb-1 [scrollbar-width:none]">
            <Button variant="primary" onClick={() => onSendToTree(ad)}>
              {t('home.ads.sendToTree')}
            </Button>
            <Button variant="wa" onClick={() => onShareStatus(ad)}>
              <WhatsAppIcon />
              {t('home.ads.toStatus')}
            </Button>
            {link ? (
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                style={
                  LINK_COLORS[linkKind(link)]
                    ? { backgroundColor: LINK_COLORS[linkKind(link)] }
                    : undefined
                }
                className={`relative inline-flex h-9 shrink-0 items-center rounded-pill px-4 text-sm font-semibold whitespace-nowrap after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] ${
                  LINK_COLORS[linkKind(link)] ? 'text-white' : 'bg-chip hover:bg-chip-hover'
                }`}
              >
                {t(`home.ads.link.${linkKind(link)}`)}
              </a>
            ) : null}
            {ad.rewardId ? (
              <Link
                to={`/rewards/draw/${ad.rewardId}`}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-pill bg-gold-soft px-4 text-sm font-semibold whitespace-nowrap text-gold-ink"
              >
                {t('home.ads.prizeLink')}
              </Link>
            ) : null}
            {ad.couponId ? (
              <Link
                to="/rewards/coupons"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-pill bg-gold-soft px-4 text-sm font-semibold whitespace-nowrap text-gold-ink"
              >
                {t('home.ads.couponLink')}
              </Link>
            ) : null}
          </div>
        </div>
      )}
    </article>
  );
}

export interface AdCarouselProps {
  ads: readonly Ad[];
  /** Views per ad id, for everyone. */
  views: Record<string, number>;
  onSendToTree: (ad: Ad) => void;
  onShareStatus: (ad: Ad) => void;
  /** Ad to start on (default: the first). */
  startId?: string | undefined;
  /** Called with the ad on screen whenever it changes (and once at start). */
  onCurrentChange?: ((ad: Ad) => void) | undefined;
}

interface StripSlide {
  ad: Ad;
  /** Index in `ads`. */
  real: number;
  clone: boolean;
}

/** How long the strip must stay still before it counts as settled (no `scrollend` support). */
const SETTLE_MS = 150;

/**
 * Horizontal, scroll-snapped strip of today's ads, in the admin's order, that advances by itself
 * (HANDOFF §3.2): images after 8 s, videos when they end, YouTube/Facebook/TikTok/Instagram after
 * 8 s unless the member starts the player. It is endless both ways (owner's request): a copy of
 * the last ad sits before the first and a copy of the first after the last; landing on a copy
 * jumps, without animation, to the real ad it copies. Ads have fixed durations, so there is no
 * pause button (owner's choice): the rotation holds while touched and for a few seconds after,
 * and doesn't run at all for reduced-motion users. Videos pause and play with a tap and have
 * their own sound button.
 */
export function AdCarousel({
  ads,
  views,
  onSendToTree,
  onShareStatus,
  startId,
  onCurrentChange,
}: AdCarouselProps) {
  const { t } = useTranslation();
  const strip = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(() =>
    Math.max(0, startId ? ads.findIndex((a) => a.id === startId) : 0),
  );
  const [visible, setVisible] = useState(false);
  const [pageVisible, setPageVisible] = useState(() => !document.hidden);
  const [held, setHeld] = useState(false);
  // The member started the current ad's player (YouTube, Facebook, TikTok, Instagram).
  const [engaged, setEngaged] = useState(false);
  const count = ads.length;
  const loop = count > 1;
  const offset = loop ? 1 : 0;
  const safeIndex = Math.min(index, Math.max(0, count - 1));
  // On screen and in front: the current video may play. Touching only holds the rotation.
  // A video playing in a list (the advertiser's page or «إعلاناتي») in front: the strip waits.
  const listPlaying = useListPlayer((s) => s.id !== null);
  const active = visible && pageVisible && !listPlaying;
  // Players (YouTube, Facebook…) load only after the strip has been on screen once.
  const [seen, setSeen] = useState(false);
  if (active && !seen) setSeen(true);
  const running = count > 1 && active && !held && !prefersReducedMotion();
  const current = ads[safeIndex];
  const currentKind = current ? adKind(current) : 'image';
  const reportCurrent = useRef(onCurrentChange);
  useLayoutEffect(() => {
    reportCurrent.current = onCurrentChange;
  }, [onCurrentChange]);
  useEffect(() => {
    if (current) reportCurrent.current?.(current);
  }, [current]);

  const slides = useMemo<StripSlide[]>(() => {
    const real = ads.map((ad, i) => ({ ad, real: i, clone: false }));
    const first = ads[0];
    const last = ads[count - 1];
    if (!loop || !first || !last) return real;
    return [
      { ad: last, real: count - 1, clone: true },
      ...real,
      { ad: first, real: 0, clone: true },
    ];
  }, [ads, count, loop]);

  const indexRef = useRef(safeIndex);
  useLayoutEffect(() => {
    indexRef.current = safeIndex;
  }, [safeIndex]);
  // Position the strip is animating to (auto-advance or a dot): ignore the slides it passes.
  const aiming = useRef<number | null>(null);
  const touching = useRef(false);
  const settleTimer = useRef<number | undefined>(undefined);

  const scrollToPos = useCallback((pos: number, smooth: boolean) => {
    const el = strip.current;
    if (!el) return;
    const rtl = getComputedStyle(el).direction === 'rtl';
    const left = (rtl ? -1 : 1) * pos * el.clientWidth;
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ left, behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'instant' });
    } else {
      el.scrollLeft = left;
    }
  }, []);

  const goToPos = useCallback(
    (pos: number) => {
      const target = slides[pos];
      if (!target) return;
      aiming.current = pos;
      setIndex(target.real);
      setEngaged(false);
      scrollToPos(pos, true);
    },
    [slides, scrollToPos],
  );
  const next = useCallback(() => {
    goToPos(indexRef.current + offset + 1);
  }, [goToPos, offset]);
  const engage = useCallback(() => {
    setEngaged(true);
  }, []);

  // Start on the admin's first ad, and stay on the same ad when the list or the width changes.
  useLayoutEffect(() => {
    scrollToPos(indexRef.current + offset, false);
  }, [count, offset, scrollToPos]);
  useEffect(() => {
    const el = strip.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      scrollToPos(indexRef.current + offset, false);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [offset, scrollToPos]);

  // Strip on screen?
  useEffect(() => {
    const el = strip.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        setVisible(Boolean(entry?.isIntersecting && entry.intersectionRatio >= 0.5));
      },
      { threshold: [0, 0.5, 1] },
    );
    io.observe(el);
    return () => {
      io.disconnect();
    };
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      setPageVisible(!document.hidden);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Timer for images and players the member hasn't started, resumable after pauses.
  const remaining = useRef(IMAGE_MS);
  useEffect(() => {
    remaining.current = currentKind === 'image' ? IMAGE_MS : LINK_MS;
  }, [safeIndex, currentKind]);
  useEffect(() => {
    const timed = currentKind !== 'video' && !engaged;
    if (!running || !timed) return;
    const startedAt = Date.now();
    const timer = window.setTimeout(next, remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt));
    };
  }, [running, currentKind, engaged, next, safeIndex]);

  // Touching the strip holds it; it resumes a few seconds after the last touch.
  const resumeTimer = useRef<number | undefined>(undefined);
  const hold = () => {
    window.clearTimeout(resumeTimer.current);
    setHeld(true);
  };
  const release = () => {
    window.clearTimeout(resumeTimer.current);
    resumeTimer.current = window.setTimeout(() => {
      setHeld(false);
    }, RESUME_AFTER_TOUCH_MS);
  };
  useEffect(
    () => () => {
      window.clearTimeout(resumeTimer.current);
      window.clearTimeout(settleTimer.current);
    },
    [],
  );

  // Once the strip stops on a copy, put the real ad in its place (same picture, no animation).
  const settle = useCallback(() => {
    const el = strip.current;
    if (!el || !el.clientWidth || touching.current) return;
    const exact = Math.abs(el.scrollLeft) / el.clientWidth;
    const pos = Math.round(exact);
    if (Math.abs(exact - pos) > 0.05) return; // still snapping: another scroll event follows
    aiming.current = null;
    const slide = slides[pos];
    if (slide?.clone) scrollToPos(slide.real + offset, false);
  }, [slides, offset, scrollToPos]);

  // Keep the index in sync when the member swipes.
  const onScroll = () => {
    const el = strip.current;
    if (!el || !el.clientWidth) return;
    if (aiming.current === null) {
      const slide = slides[Math.round(Math.abs(el.scrollLeft) / el.clientWidth)];
      if (slide && slide.real !== indexRef.current) {
        setIndex(slide.real);
        setEngaged(false);
      }
    }
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(settle, SETTLE_MS);
  };

  if (!count) {
    return <p className="ps-4 pe-4 py-6 text-center text-sm text-sub">{t('home.ads.empty')}</p>;
  }

  const isNear = (i: number) => {
    const d = Math.abs(i - safeIndex);
    return Math.min(d, count - d) <= 1;
  };

  return (
    <section aria-roledescription="carousel" aria-label={t('home.ads.label')} className="pb-2">
      <div
        ref={strip}
        onScroll={onScroll}
        onPointerDown={hold}
        onPointerUp={release}
        onPointerCancel={release}
        onTouchStart={() => {
          touching.current = true;
          aiming.current = null;
        }}
        onTouchEnd={() => {
          touching.current = false;
          window.clearTimeout(settleTimer.current);
          settleTimer.current = window.setTimeout(settle, SETTLE_MS);
        }}
        onTouchCancel={() => {
          touching.current = false;
        }}
        onFocus={hold}
        onBlur={release}
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((s, pos) => (
          <Slide
            key={s.clone ? `clone-${String(pos)}-${s.ad.id}` : s.ad.id}
            ad={s.ad}
            index={s.real}
            count={count}
            current={!s.clone && s.real === safeIndex}
            near={!s.clone && seen && isNear(s.real)}
            clone={s.clone}
            running={running && !engaged}
            playing={active}
            views={views[s.ad.id] ?? 0}
            onVideoEnded={next}
            onEngage={engage}
            onYouTubeEnded={next}
            onSendToTree={onSendToTree}
            onShareStatus={onShareStatus}
          />
        ))}
      </div>
      {count > 1 ? (
        <div className="flex items-center justify-center gap-1 pt-2">
          {ads.map((ad, i) => (
            <button
              key={ad.id}
              type="button"
              aria-label={t('home.ads.goTo', { index: i + 1 })}
              aria-current={i === safeIndex ? 'true' : undefined}
              onClick={() => {
                goToPos(i + offset);
              }}
              className="group grid size-6 place-items-center"
            >
              <span
                className={cn(
                  'block h-1.5 rounded-pill transition-all',
                  i === safeIndex ? 'w-4 bg-ink' : 'w-1.5 bg-line group-hover:bg-sub',
                )}
              />
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
