import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Ad } from '@/api/home';
import { PlayIcon, SoundOffIcon, SoundOnIcon, WhatsAppIcon } from '@/components/icons';
import { LINK_COLORS } from './linkColors';
import { Button } from '@/components/ui/Button';
import { adKind, adTarget, linkKind, socialEmbed, youTubeEmbedSrc, youTubeThumb } from '@/lib/ads';
import { recordAdView } from '@/api/advertisers';
import { useWatchingAd } from '@/features/levels/adWatch';
import { AD_VIDEO_ATTR, useAdSound } from './adSound';
import { IMAGE_MS, LINK_MS } from './adTiming';
import { videoPreload } from './videoPreload';
import { AdvertiserLine, Description, LinkCard, Poster } from './AdSlideParts';

/** An ad counts as viewed after this long on screen. */
const VIEW_AFTER_MS = 2000;
const YT_ORIGIN = /^https:\/\/www\.youtube(-nocookie)?\.com$/;

export interface SlideProps {
  ad: Ad;
  index: number;
  count: number;
  current: boolean;
  /** Current or next to it: its player may load. Others show a still picture. */
  near: boolean;
  /** The ad that comes next while the strip is on screen: its video loads its first bytes. */
  upNext?: boolean;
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

/** One ad in the strip: its media, the advertiser, the description and the share buttons. */
export function Slide({
  ad,
  index,
  count,
  current,
  near,
  upNext = false,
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
    // Seen only for a moment while the strip wraps around: the poster (or a dark frame), and
    // never the video itself.
    media = ad.poster ? (
      <img src={ad.poster} alt="" className="size-full bg-black object-contain" />
    ) : (
      <div className="size-full bg-black" />
    );
  } else if (kind === 'video') {
    media = (
      <>
        <video
          ref={video}
          src={ad.url}
          // Shown until the first frame arrives (older ads have none: black, as before).
          poster={ad.poster || undefined}
          {...{ [AD_VIDEO_ATTR]: '' }}
          muted
          playsInline
          // Downloaded once it is the ad on screen (strip visible, app in front); the next ad
          // only fetches its header and first frame, so it starts without a black pause.
          preload={videoPreload({ current, playing, upNext })}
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
