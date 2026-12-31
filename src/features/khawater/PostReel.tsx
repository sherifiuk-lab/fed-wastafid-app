import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Post } from '@/api/posts';
import { cn } from '@/components/ui/cn';
import { frameFit, isTall } from './photo';
import { allowReelSound } from './reelVideos';
import { ReelsViewer } from './ReelsViewer';
import type { Reel } from './stories/reel';

/**
 * A video story posted to «خواطر», the full width of the screen. A tall video is a reel, 9:16 up
 * to most of the screen's height; a wide or square one keeps its own shape, so its sides are
 * not cut off. It plays without sound while it is on screen; a tap opens it full screen, where
 * a swipe up goes from a reel to the next one (a wide or square video opens by itself).
 */
export function PostReel({ post, reel }: { post: Post; reel: Reel }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  // Older posts have no size saved: the video's own, once it is known.
  const [own, setOwn] = useState<{ w: number; h: number } | null>(null);
  const size = post.image_w > 0 && post.image_h > 0 ? { w: post.image_w, h: post.image_h } : own;
  const tall = isTall(size?.w ?? 0, size?.h ?? 0);
  const frame = frameFit(size?.w ?? 0, size?.h ?? 0);

  useEffect(() => {
    const v = video.current;
    if (!v || open || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) void v.play().catch(() => undefined);
        else v.pause();
      },
      { threshold: 0.6 },
    );
    io.observe(v);
    return () => {
      io.disconnect();
    };
  }, [reel.url, open]);

  return (
    <div className="mt-3">
      <button
        type="button"
        aria-label={t('khawater.reel.open', { name: post.author.name })}
        onClick={() => {
          video.current?.pause();
          allowReelSound();
          setOpen(true);
        }}
        className={cn(
          'relative block w-full overflow-hidden bg-[radial-gradient(circle_at_50%_40%,var(--color-photo-a),var(--color-photo-b)_75%)]',
          tall && 'aspect-[9/16] max-h-[82dvh]',
        )}
        style={tall ? undefined : { aspectRatio: frame.ratio }}
      >
        <video
          ref={video}
          src={reel.url}
          poster={reel.poster || undefined}
          muted
          loop
          playsInline
          preload="metadata"
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (v.videoWidth > 0) setOwn({ w: v.videoWidth, h: v.videoHeight });
          }}
          className={cn(
            'pointer-events-none size-full',
            !tall && frame.fit === 'contain' ? 'object-contain' : 'object-cover',
          )}
        />
        {/* Silent in the feed: the sound comes full screen. */}
        <span
          aria-hidden
          className="absolute end-3 bottom-3 grid size-8 place-items-center rounded-full bg-black/50 text-white"
        >
          <svg
            viewBox="0 0 24 24"
            width="17"
            height="17"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
            <path d="m16 9.5 5 5m0-5-5 5" />
          </svg>
        </span>
      </button>
      {open ? (
        <ReelsViewer
          first={post}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}
