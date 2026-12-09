import { useTranslation } from 'react-i18next';
import type { Post } from '@/api/posts';

export function ReactionFaces({ post }: { post: Post }) {
  const { t } = useTranslation();
  const icons = [
    ...(post.likes > 0 ? [{ k: 'like', e: '👍', c: 'bg-like' }] : []),
    ...(post.loves > 0 ? [{ k: 'love', e: '❤️', c: 'bg-love' }] : []),
  ];
  if (!icons.length) return null;
  return (
    <span
      className="flex ps-1.5"
      aria-label={t('khawater.reactionsLabel', { likes: post.likes, loves: post.loves })}
    >
      {icons.map((i) => (
        <span
          key={i.k}
          aria-hidden
          className={`-ms-1.5 grid size-5 place-items-center rounded-full border-2 border-surface text-[10px] ${i.c}`}
        >
          {i.e}
        </span>
      ))}
    </span>
  );
}
