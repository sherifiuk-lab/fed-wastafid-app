import type { TFunction } from 'i18next';
import type { Post } from '@/api/posts';
import { formatCount } from '@/lib/format';

/** «إنت و٢٣ غيرك» / «زينب و٥ غيرهم» / «زينب», like the big social apps. */
export function reactionLine(post: Post, t: TFunction): string | null {
  const total = post.reactors_count;
  if (total <= 0) return null;
  if (post.my_reaction)
    return total === 1
      ? t('khawater.you')
      : t('khawater.you_others', { n: formatCount(total - 1) });
  const first = post.reactors[0];
  if (!first) return formatCount(total);
  return total === 1
    ? first
    : t('khawater.name_others', { name: first, n: formatCount(total - 1) });
}
