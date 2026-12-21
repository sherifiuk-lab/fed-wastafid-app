import { useState } from 'react';
import { frameFit } from './photo';

/**
 * A picture in the feed, the full width of the card, the way the big social apps show one: in
 * a 4:5 to 1.91:1 frame that keeps its height before the picture arrives. A picture close to
 * the frame's shape fills it edge to edge; a much taller or wider one (a flyer, a long screen
 * shot) is shown whole, centred on a blurred, dimmed copy of itself that fills the rest of the
 * frame, so no writing on it is cut off. When the post has no size for it, the picture's own
 * size is read once it has loaded.
 */
export function FeedImage({ src, alt, w, h }: { src: string; alt: string; w: number; h: number }) {
  const [own, setOwn] = useState<{ w: number; h: number } | null>(null);
  const size = w > 0 && h > 0 ? { w, h } : own;
  const { ratio, fit } = frameFit(size?.w ?? 0, size?.h ?? 0);
  const whole = fit === 'contain';
  return (
    <span className="relative block w-full overflow-hidden bg-chip" style={{ aspectRatio: ratio }}>
      {whole ? (
        <img
          src={src}
          alt=""
          aria-hidden
          decoding="async"
          className="absolute inset-0 size-full scale-110 object-cover blur-2xl brightness-75"
        />
      ) : null}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        onLoad={(e) => {
          const img = e.currentTarget;
          if (!own && img.naturalWidth > 0 && img.naturalHeight > 0) {
            setOwn({ w: img.naturalWidth, h: img.naturalHeight });
          }
        }}
        className={`relative size-full ${whole ? 'object-contain' : 'object-cover'}`}
      />
    </span>
  );
}
