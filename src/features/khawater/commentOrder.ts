import type { PostComment } from '@/api/posts';

/** newest: last written first. top: most reactions and replies first. all: as written, everything open. */
export type CommentOrder = 'newest' | 'top' | 'all';
export const COMMENT_ORDERS: CommentOrder[] = ['newest', 'top', 'all'];

/** The comments themselves (no replies), in the order asked for. */
export function orderComments(thread: PostComment[], order: CommentOrder): PostComment[] {
  const top = thread
    .filter((c) => !c.parent_id)
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  if (order === 'all') return top;
  top.reverse();
  if (order === 'newest') return top;
  const replies = new Map<string, number>();
  for (const c of thread)
    if (c.parent_id) replies.set(c.parent_id, (replies.get(c.parent_id) ?? 0) + 1);
  // My own reaction does not count, so a comment never jumps away from under my finger.
  const score = (c: PostComment) => c.likes - (c.my_reaction ? 1 : 0) + (replies.get(c.id) ?? 0);
  return top.sort((a, b) => score(b) - score(a));
}
