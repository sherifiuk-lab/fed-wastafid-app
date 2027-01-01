import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Post } from '@/api/posts';
import { SoundOffIcon, SoundOnIcon } from '@/components/icons';
import { cn } from '@/components/ui/cn';
import { addFeedVideo, setFeedSound, useFeedSound } from './feed/videos';
import { frameFit, isTall } from './photo';
import { allowReelSound } from './reelVideos';
import { ReelsViewer } from './ReelsViewer';
import type { Reel } from './stories/reel';

/**
 * A video story posted to «خواطر», the full width of the screen. A tall video is a reel, 9:16 up
 * to most of the screen's height; a wide or square one keeps its own shape, so its sides are
 * not cut off. It plays while it is the one in the middle of the screen (feed/videos.ts). 🔊 turns
 * the sound on or off in its place, for every video of the feed; a tap anywhere else opens it full
 * screen, where a swipe up goes from a reel to the next one (a wide or square video opens by
 * itself).
 */
export function PostReel({ post, reel }: { post: Post; reel: Reel }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const host = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const sound = useFeedSound((s) => s.sound === true && !s.refused);
  // Older posts have no size saved: the video's own, once it is known.
  const [own, setOwn] = useState<{ w: number; h: number } | null>(null);
  const size = post.image_w > 0 && post.image_h > 0 ? { w: post.image_w, h: post.image_h } : own;
  const tall = isTall(size?.w ?? 0, size?.h ?? 0);
  const frame = frameFit(size?.w ?? 0, size?.h ?? 0);
  const fit = !tall && frame.fit === 'contain' ? 'object-contain' : 'object-cover';
  const name = post.author.name;

  useEffect(() => {
    const box = host.current;
    if (!box) return;
    return addFeedVideo({
      host: box,
      url: reel.url,
      label: t('khawater.reel.of', { name }),
      onSize: (w, h) => {
        setOwn({ w, h });
      },
      onTime: (part) => {
        if (bar.current) bar.current.style.transform = `scaleX(${String(part)})`;
      },
    });
  }, [reel.url, name, t]);

  return (
    <div className="relative mt-3">
      <button
        type="button"
        aria-label={t('khawater.reel.open', { name })}
        onClick={() => {
          allowReelSound();
          setOpen(true);
        }}
        className={cn(
          'relative block w-full overflow-hidden bg-[radial-gradient(circle_at_50%_40%,var(--color-photo-a),var(--color-photo-b)_75%)]',
          tall && 'aspect-[9/16] max-h-[82dvh]',
        )}
        style={tall ? undefined : { aspectRatio: frame.ratio }}
      >
        {/* Under the video until its first picture. */}
        {reel.poster ? (
          <img
            src={reel.poster}
            alt=""
            loading="lazy"
            className={cn('absolute inset-0 size-full', fit)}
          />
        ) : null}
        <span
          ref={host}
          className={cn(
            'pointer-events-none absolute inset-0 [&>video]:size-full',
            fit === 'object-contain' ? '[&>video]:object-contain' : '[&>video]:object-cover',
          )}
        />
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-white/30">
          <span
            ref={bar}
            className="block h-full origin-left scale-x-0 bg-white rtl:origin-right"
          />
        </span>
      </button>
      <button
        type="button"
        aria-label={t(sound ? 'khawater.reel.soundOff' : 'khawater.reel.soundOn')}
        aria-pressed={sound}
        // Its tap is for this sound: it must not start a radio that waits for a touch.
        data-radio-control
        onClick={() => {
          setFeedSound(!sound);
        }}
        className={cn(
          'absolute end-3 bottom-3.5 grid size-12 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white',
          sound ? 'bg-white text-[#06302a]' : 'bg-black/65 text-white',
        )}
      >
        {sound ? <SoundOnIcon /> : <SoundOffIcon />}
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
