import type { TFunction } from 'i18next';
import type { Post } from '@/api/posts';
import { formatCount } from '@/lib/format';

/** «انت وزينب و٢٢ كمان» with the reaction faces. */
export function reactionLine(post: Post, t: TFunction): string | null {
  const total = post.reactors_count;
  if (total <= 0) return null;
  const names = [...(post.liked || post.loved ? [t('khawater.you')] : []), ...post.reactors].slice(
    0,
    2,
  );
  const rest = total - names.length;
  const joined = names.join(t('khawater.and'));
  if (!names.length) return formatCount(total);
  if (rest <= 0) return joined;
  return rest === 1
    ? t('khawater.andOne', { names: joined })
    : t('khawater.andMore', { names: joined, count: formatCount(rest) });
}
