import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { markPostRead, reactToPost, type Post, type ReactionKind } from '@/api/posts';
import { toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { useSession } from '@/state/session';
import { patchPost } from './queries';

/** 👍 / ❤️ / «قرأت»: shown at once, then replaced by the server's counts. */
export function usePostActions(post: Post) {
  const queryClient = useQueryClient();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  const [busy, setBusy] = useState(false);

  const run = async (optimistic: Post, send: () => Promise<Post>) => {
    patchPost(queryClient, optimistic);
    setBusy(true);
    try {
      patchPost(queryClient, await send());
    } catch (e) {
      patchPost(queryClient, post);
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  /** A reaction (a new one replaces the old one), or null to take mine back. */
  const react = (kind: ReactionKind | null) => {
    const was = post.my_reaction as ReactionKind | null;
    if (kind === was) kind = null;
    const counts = { ...post.reaction_counts };
    if (was) counts[was] = Math.max(0, (counts[was] ?? 1) - 1);
    if (kind) counts[kind] = (counts[kind] ?? 0) + 1;
    const next: Post = {
      ...post,
      my_reaction: kind,
      reaction_counts: counts,
      liked: kind === 'like',
      loved: kind === 'love',
      likes: counts.like ?? 0,
      loves: counts.love ?? 0,
      reactors_count: post.reactors_count + (was ? 0 : 1) - (kind ? 0 : 1),
    };
    void run(next, () =>
      kind
        ? reactToPost(phone, post.id, kind, true)
        : reactToPost(phone, post.id, was ?? 'like', false),
    );
  };

  const read = () => {
    if (post.read || post.mine) return;
    void run({ ...post, read: true, reads: post.reads + 1 }, () => markPostRead(phone, post.id));
  };

  return { react, read, busy };
}
