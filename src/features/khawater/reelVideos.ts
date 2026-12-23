/**
 * The <video> elements of the full-screen reels, the same few used again for every reel.
 *
 * An iPhone lets a video play with sound only after a touch on that very element, so a new
 * element for each reel would go silent as the swipe reaches it. These are allowed once, by
 * the tap that opens the reels, and keep the permission whatever they play next.
 */
const POOL = 3; // The reel on screen and one on each side.
const videos: HTMLVideoElement[] = [];
const busy = new Map<string, HTMLVideoElement>();

function create(): HTMLVideoElement {
  const v = document.createElement('video');
  v.loop = true;
  v.playsInline = true;
  videos.push(v);
  return v;
}

/** Call straight from a tap's handler: `load()` there allows the element to play with sound. */
export function allowReelSound(): void {
  while (videos.length < POOL) create();
  const taken = new Set(busy.values());
  for (const v of videos) if (!taken.has(v)) v.load();
}

/** A free element for this reel; give it back with `releaseReelVideo`. */
export function takeReelVideo(id: string): HTMLVideoElement {
  const taken = new Set(busy.values());
  const v = busy.get(id) ?? videos.find((x) => !taken.has(x)) ?? create();
  busy.set(id, v);
  return v;
}

/** Stops it, drops its file, and frees it for the next reel. */
export function releaseReelVideo(id: string): void {
  const v = busy.get(id);
  if (!v) return;
  busy.delete(id);
  v.pause();
  v.remove();
  v.removeAttribute('src');
  v.removeAttribute('poster');
  v.load();
}
