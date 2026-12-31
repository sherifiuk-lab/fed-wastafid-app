/** Tells who listens that the member just did something the app counts or reacts to. */
const COUNTED =
  /\/rpc\/(post_create|post_comment|story_create|draw_join|follow_many|follow_member|add_members)/;
type Did = (what: string) => void;
const listeners = new Set<Did>();

export function onDid(fn: Did): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function tellDid(url: string, ok: boolean): void {
  const what = ok ? COUNTED.exec(url)?.[1] : undefined;
  if (what) for (const fn of listeners) fn(what);
}
