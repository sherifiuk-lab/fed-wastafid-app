import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { markPostRead, reactToPost, type Post } from '@/api/posts';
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

  const react = (kind: 'like' | 'love') => {
    const on = kind === 'like' ? !post.liked : !post.loved;
    const delta = on ? 1 : -1;
    const was = post.liked || post.loved;
    const next: Post =
      kind === 'like'
        ? { ...post, liked: on, likes: post.likes + delta }
        : { ...post, loved: on, loves: post.loves + delta };
    const now = next.liked || next.loved;
    next.reactors_count = post.reactors_count + (now === was ? 0 : now ? 1 : -1);
    void run(next, () => reactToPost(phone, post.id, kind, on));
  };

  const read = () => {
    if (post.read || post.mine) return;
    void run({ ...post, read: true, reads: post.reads + 1 }, () => markPostRead(phone, post.id));
  };

  return { react, read, busy };
}
