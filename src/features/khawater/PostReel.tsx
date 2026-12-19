import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Post } from '@/api/posts';
import { reelCard, type Reel } from './stories/reel';
import { StoryViewer } from './stories/StoryViewer';

/**
 * A story posted to «خواطر»: tall like the stories (9:16), at most most of the screen high.
 * A video plays without sound while it is on screen; a tap opens it full screen.
 */
export function PostReel({ post, reel }: { post: Post; reel: Reel }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = video.current;
    if (!v || typeof IntersectionObserver === 'undefined') return;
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
  }, [reel.url]);

  return (
    <div className="mt-3 flex justify-center bg-black">
      <button
        type="button"
        aria-label={t('khawater.reel.open', { name: post.author.name })}
        onClick={() => {
          video.current?.pause();
          setOpen(true);
        }}
        className="relative block aspect-[9/16] overflow-hidden bg-[#1d2733]"
        style={{ width: 'min(100%, calc(78dvh * 9 / 16))' }}
      >
        {reel.type === 'image' ? (
          <img
            src={reel.url}
            alt={t('khawater.photo.alt', { name: post.author.name })}
            loading="lazy"
            decoding="async"
            className="size-full object-cover"
          />
        ) : (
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
        )}
        <span className="absolute start-2 top-2 rounded-pill bg-black/55 px-2.5 py-1 text-xs font-extrabold text-white">
          🎬 {t('khawater.reel.label')}
        </span>
        {reel.type === 'video' ? (
          <span
            aria-hidden
            className="absolute inset-0 m-auto grid size-14 place-items-center rounded-full bg-black/40 text-2xl text-white"
          >
            ▶
          </span>
        ) : null}
      </button>
      {open ? (
        <StoryViewer
          cards={[reelCard(post, reel)]}
          start={{ card: 0, item: 0 }}
          fromPost
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}
