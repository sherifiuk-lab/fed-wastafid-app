/** Tells who listens that the member just did something the day's line on «الرئيسية» counts. */
const COUNTED =
  /\/rpc\/(post_create|post_comment|story_create|draw_join|follow_many|follow_member|add_members)/;
const listeners = new Set<() => void>();

export function onDid(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function tellDid(url: string, ok: boolean): void {
  if (ok && COUNTED.test(url)) for (const fn of listeners) fn();
}
