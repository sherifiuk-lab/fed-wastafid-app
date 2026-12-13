import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Ad } from '@/api/home';
import { cn } from '@/components/ui/cn';
import { adKind } from '@/lib/ads';
import { useListPlayer } from './listPlayer';
import { IMAGE_MS, LINK_MS } from './adTiming';
import { Slide } from './AdSlide';

/** After the user touches the strip, auto-advance resumes once they leave it alone. */
const RESUME_AFTER_TOUCH_MS = 6000;

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
  // The ad the strip moves to next: its video fetches its first bytes ahead of time.
  const upNext = count > 1 ? (safeIndex + 1) % count : -1;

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
            upNext={!s.clone && active && s.real === upNext}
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
