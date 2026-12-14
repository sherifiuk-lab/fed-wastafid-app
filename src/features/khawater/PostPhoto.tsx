import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Post } from '@/api/posts';
import { PhotoViewer } from '@/components/ui/PhotoViewer';
import { clampRatio } from './photo';

/**
 * A post's photo from edge to edge, in the feed's shape (4:5 to 1.91:1). Its box is kept
 * before the picture arrives, so the feed does not jump. Tap to see it big.
 */
export function PostPhoto({ post }: { post: Post }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const name = post.author.name;
  return (
    <>
      <button
        type="button"
        aria-label={t('khawater.photo.open', { name })}
        onClick={() => {
          setOpen(true);
        }}
        className="mt-3 block w-full overflow-hidden bg-chip"
        style={{ aspectRatio: clampRatio(post.image_w, post.image_h) }}
      >
        <img
          src={post.image}
          alt={t('khawater.photo.alt', { name })}
          loading="lazy"
          decoding="async"
          className="size-full object-cover"
        />
      </button>
      <PhotoViewer src={post.image} name={name} open={open} onOpenChange={setOpen} whole />
    </>
  );
}
