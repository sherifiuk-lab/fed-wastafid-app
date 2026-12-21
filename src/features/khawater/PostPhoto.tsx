import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Post } from '@/api/posts';
import { PhotoViewer } from '@/components/ui/PhotoViewer';
import { FeedImage } from './FeedImage';

/**
 * A post's photo from edge to edge, in the feed's frame (see `FeedImage`). Tap to see it big.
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
        className="mt-3 block w-full"
      >
        <FeedImage
          src={post.image}
          alt={t('khawater.photo.alt', { name })}
          w={post.image_w}
          h={post.image_h}
        />
      </button>
      <PhotoViewer src={post.image} name={name} open={open} onOpenChange={setOpen} whole />
    </>
  );
}
