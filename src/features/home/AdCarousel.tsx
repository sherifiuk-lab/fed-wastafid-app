import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Ad } from '@/api/home';
import { EyeIcon, PlayIcon, SoundOffIcon, SoundOnIcon, WhatsAppIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { adKind, linkKind, safeLink, youTubeId } from '@/lib/ads';
import { Avatar } from '@/components/ui/Avatar';
import { formatCompact, formatCount } from '@/lib/format';
import { recordAdView } from '@/api/advertisers';
import { AD_VIDEO_ATTR, useAdSound } from './adSound';

/** Images (and YouTube before the user presses play) advance after 8 s (HANDOFF §3.2). */
export const IMAGE_MS = 8000;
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
  /** Auto-advance timer running (more than one ad, nothing holding the strip). */
  running: boolean;
  /** The strip is on screen (and the app in front): the current video may play. */
  playing: boolean;
  opens: number;
  /** Everyone's views of this ad (live). */
  views: number;
  /** Image/YouTube timer progress is drawn by CSS; videos report their own progress. */
  onVideoEnded: () => void;
  onYouTubePlaying: (playing: boolean) => void;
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

function Slide({
  ad,
  index,
  count,
  current,
  running,
  playing,
  opens,
  views,
  onVideoEnded,
  onYouTubePlaying,
  onYouTubeEnded,
  onSendToTree,
  onShareStatus,
}: SlideProps) {
  const { t } = useTranslation();
  const kind = adKind(ad);
  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [videoProgress, setVideoProgress] = useState(0);
  const link = kind === 'youtube' ? safeLink(ad.url) : safeLink(ad.link);
  const ytId = kind === 'youtube' ? youTubeId(ad.url) : null;

  const muted = useAdSound((st) => st.muted);
  const setMuted = useAdSound((st) => st.setMuted);
  // Tapping the video pauses it (and tapping again plays it): the member's choice.
  const [userPaused, setUserPaused] = useState(false);
  // Autoplay can be refused (iPhone Low Power Mode, data saver): then a play button shows.
  const [needsTap, setNeedsTap] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const [buffering, setBuffering] = useState(false);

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
    if (!v) return;
    if (current && playing && !userPaused) play();
    else v.pause();
  }, [current, playing, userPaused, play]);

  useEffect(() => {
    if (video.current) video.current.muted = muted;
  }, [muted]);

  // A view = the ad stayed on screen for 2 s; every time it comes back counts again (owner's choice).
  useEffect(() => {
    if (!current || !playing) return;
    const timer = window.setTimeout(() => {
      void recordAdView(ad.id).catch(() => undefined);
    }, VIEW_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [current, playing, ad.id]);

  // A slide that goes off screen starts again unpaused next time (state adjusted during render).
  const [wasCurrent, setWasCurrent] = useState(current);
  if (wasCurrent !== current) {
    setWasCurrent(current);
    if (!current) setUserPaused(false);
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
    frame.current?.contentWindow?.postMessage(
      JSON.stringify({ event: 'command', func: 'pauseVideo', args: '' }),
      '*',
    );
  }, [current]);

  // YouTube player events via postMessage (no extra script): 1 = playing, 2 = paused, 0 = ended.
  useEffect(() => {
    if (!ytId) return;
    const onMessage = (e: MessageEvent) => {
      if (!YT_ORIGIN.test(e.origin) || e.source !== frame.current?.contentWindow) return;
      let data: unknown = e.data;
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      const d = data as { event?: string; info?: unknown };
      const state =
        d.event === 'onStateChange'
          ? d.info
          : (d.info as { playerState?: unknown } | undefined)?.playerState;
      if (state === 1) onYouTubePlaying(true);
      else if (state === 0) onYouTubeEnded();
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
    };
  }, [ytId, onYouTubePlaying, onYouTubeEnded]);

  const listen = () => {
    frame.current?.contentWindow?.postMessage(
      JSON.stringify({ event: 'listening', id: ad.id, channel: 'widget' }),
      '*',
    );
  };

  const title = ad.title.trim();

  return (
    <article
      aria-roledescription="slide"
      aria-label={t('home.ads.slide', { index: index + 1, count })}
      className="w-full shrink-0 snap-center snap-always"
    >
      <div className="relative aspect-video overflow-hidden bg-black">
        {kind === 'image' ? (
          link ? (
            <a href={link} target="_blank" rel="noopener noreferrer" className="block size-full">
              <img
                src={ad.url}
                alt={title}
                className="size-full object-cover"
                loading={index === 0 ? 'eager' : 'lazy'}
              />
            </a>
          ) : (
            <img
              src={ad.url}
              alt={title}
              className="size-full object-cover"
              loading={index === 0 ? 'eager' : 'lazy'}
            />
          )
        ) : kind === 'video' ? (
          <>
            <video
              ref={video}
              src={ad.url}
              {...{ [AD_VIDEO_ATTR]: '' }}
              muted
              playsInline
              preload={current ? 'auto' : 'metadata'}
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
        ) : (
          <iframe
            ref={frame}
            title={t('home.ads.youtubeTitle', { title: title || t('home.share.untitled') })}
            src={`https://www.youtube-nocookie.com/embed/${ytId ?? ''}?enablejsapi=1&playsinline=1&rel=0&origin=${encodeURIComponent(window.location.origin)}`}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            loading="lazy"
            onLoad={listen}
            className="size-full border-0"
          />
        )}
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
          ) : current ? (
            <div
              key={`${ad.id}-${String(index)}`}
              className="fw-ad-progress h-full bg-live"
              style={{ animationPlayState: running ? 'running' : 'paused' }}
            />
          ) : null}
        </div>
      </div>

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
              className="relative inline-flex h-9 shrink-0 items-center rounded-pill bg-chip px-4 text-sm font-semibold whitespace-nowrap hover:bg-chip-hover after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']"
            >
              {t(`home.ads.link.${linkKind(link)}`)}
            </a>
          ) : null}
          <span
            title={t('home.ads.opensLabel')}
            aria-label={`${t('home.ads.opensLabel')}: ${formatCount(opens)}`}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-pill bg-chip px-3 text-sm font-semibold tabular-nums"
          >
            <EyeIcon />
            {t('home.ads.opens', { count: opens, formatted: formatCount(opens) })}
          </span>
        </div>
      </div>
    </article>
  );
}

export interface AdCarouselProps {
  ads: readonly Ad[];
  perAd: Record<string, number>;
  /** Views per ad id, for everyone. */
  views: Record<string, number>;
  onSendToTree: (ad: Ad) => void;
  onShareStatus: (ad: Ad) => void;
}

/**
 * Horizontal, scroll-snapped strip of today's ads that advances by itself (HANDOFF §3.2):
 * images after 8 s, videos when they end, YouTube after 8 s unless the user starts it, then
 * when it ends. Ads have fixed durations, so there is no pause button (owner's choice): the
 * rotation holds while touched and for a few seconds after, and doesn't run at all for
 * reduced-motion users. Videos pause and play with a tap and have their own sound button.
 */
export function AdCarousel({ ads, perAd, views, onSendToTree, onShareStatus }: AdCarouselProps) {
  const { t } = useTranslation();
  const strip = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(false);
  const [pageVisible, setPageVisible] = useState(() => !document.hidden);
  const [held, setHeld] = useState(false);
  const [ytPlaying, setYtPlaying] = useState(false);
  const count = ads.length;
  // On screen and in front: the current video may play. Touching only holds the rotation.
  const active = visible && pageVisible;
  const running = count > 1 && active && !held && !prefersReducedMotion();
  const current = ads[Math.min(index, count - 1)];
  const currentKind = current ? adKind(current) : 'image';

  const goTo = useCallback(
    (next: number) => {
      if (!count) return;
      const target = ((next % count) + count) % count;
      setIndex(target);
      setYtPlaying(false);
      const el = strip.current;
      if (el) {
        const rtl = getComputedStyle(el).direction === 'rtl';
        el.scrollTo({
          left: (rtl ? -1 : 1) * target * el.clientWidth,
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        });
      }
    },
    [count],
  );
  const next = useCallback(() => {
    goTo(index + 1);
  }, [goTo, index]);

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

  // Timer for images and not-yet-playing YouTube, resumable after pauses.
  const remaining = useRef(IMAGE_MS);
  useEffect(() => {
    remaining.current = IMAGE_MS;
  }, [index]);
  useEffect(() => {
    const timed = currentKind === 'image' || (currentKind === 'youtube' && !ytPlaying);
    if (!running || !timed) return;
    const startedAt = Date.now();
    const timer = window.setTimeout(next, remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt));
    };
  }, [running, currentKind, ytPlaying, next, index]);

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
    },
    [],
  );

  // Keep the index in sync when the user swipes.
  const onScroll = () => {
    const el = strip.current;
    if (!el || !el.clientWidth) return;
    const i = Math.round(Math.abs(el.scrollLeft) / el.clientWidth);
    if (i !== index && i < count) {
      setIndex(i);
      setYtPlaying(false);
    }
  };

  if (!count) {
    return <p className="ps-4 pe-4 py-6 text-center text-sm text-sub">{t('home.ads.empty')}</p>;
  }

  return (
    <section aria-roledescription="carousel" aria-label={t('home.ads.label')} className="pb-2">
      <div
        ref={strip}
        onScroll={onScroll}
        onPointerDown={hold}
        onPointerUp={release}
        onPointerCancel={release}
        onFocus={hold}
        onBlur={release}
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {ads.map((ad, i) => (
          <Slide
            key={ad.id}
            ad={ad}
            index={i}
            count={count}
            current={i === index}
            running={running}
            playing={active}
            opens={perAd[ad.id] ?? 0}
            views={views[ad.id] ?? 0}
            onVideoEnded={next}
            onYouTubePlaying={setYtPlaying}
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
              aria-current={i === index ? 'true' : undefined}
              onClick={() => {
                goTo(i);
              }}
              className="group grid size-6 place-items-center"
            >
              <span
                className={cn(
                  'block h-1.5 rounded-pill transition-all',
                  i === index ? 'w-4 bg-ink' : 'w-1.5 bg-line group-hover:bg-sub',
                )}
              />
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
