import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Post } from '@/api/posts';
import { FeedImage } from './FeedImage';
import { ReelsViewer } from './ReelsViewer';
import type { Reel } from './stories/reel';

/**
 * A story posted to «خواطر»: the full width of the screen. A picture sits in the feed's frame
 * like any post photo (see `FeedImage`); a video is a reel, tall (9:16) up to most of the
 * screen's height. A video plays without sound while it is on screen; a tap opens the
 * reels full screen, where a swipe up goes on to the next one.
 */
export function PostReel({ post, reel }: { post: Post; reel: Reel }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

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
          setOpen(true);
        }}
        className={
          reel.type === 'image'
            ? 'block w-full'
            : 'relative block aspect-[9/16] max-h-[82dvh] w-full overflow-hidden bg-[#1d2733]'
        }
      >
        {reel.type === 'image' ? (
          <FeedImage
            src={reel.url}
            alt={t('khawater.photo.alt', { name: post.author.name })}
            w={post.image_w}
            h={post.image_h}
          />
        ) : (
          <>
            <video
              ref={video}
              src={reel.url}
              poster={reel.poster || undefined}
              muted
              loop
              playsInline
              preload="metadata"
              className="pointer-events-none size-full object-cover"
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
          </>
        )}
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
