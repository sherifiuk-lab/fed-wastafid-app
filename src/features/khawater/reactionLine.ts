import type { TFunction } from 'i18next';
import type { Post } from '@/api/posts';
import { formatCompact } from '@/lib/format';

/** «إنت و٢٣ غيرك» / «زينب وواحد غيره» / «زينب», like the big social apps. */
export function reactionLine(post: Post, t: TFunction): string | null {
  const total = post.reactors_count;
  if (total <= 0) return null;
  if (post.my_reaction) {
    if (total === 1) return t('khawater.you');
    if (total === 2) return t('khawater.you_other');
    return t('khawater.you_others', { n: formatCompact(total - 1) });
  }
  const first = post.reactors[0];
  if (!first) return formatCompact(total);
  if (total === 1) return first;
  if (total === 2) return t('khawater.name_other', { name: first });
  return t('khawater.name_others', { name: first, n: formatCompact(total - 1) });
}
