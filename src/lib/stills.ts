/** Small pictures of what a video or a camera shows, for the check (functions/shared/guard.ts). */

const SIDE = 384;
const COLS = 3;
/** Where in the video, as a part of its length: a sheet of nine. */
export const MOMENTS = [0.03, 0.14, 0.25, 0.37, 0.49, 0.61, 0.73, 0.85, 0.96];

/** The largest size with this shape that fits in a square. */
export function fit(w: number, h: number, side: number): { w: number; h: number } {
  const k = Math.min(1, side / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

const until = (v: HTMLVideoElement, event: string, ms: number): Promise<void> =>
  new Promise((yes, no) => {
    const timer = setTimeout(() => {
      no(new Error(event));
    }, ms);
    v.addEventListener(
      event,
      () => {
        clearTimeout(timer);
        yes();
      },
      { once: true },
    );
  });

const toJpeg = (canvas: HTMLCanvasElement): Promise<Blob | null> =>
  new Promise((resolve) => {
    canvas.toBlob(resolve, 'image/jpeg', 0.8);
  });

/** One JPEG with stills from all along the video (or a GIF's first picture); null when it can't. */
export async function stillsOf(file: Blob): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  if (file.type.startsWith('image/')) {
    const picture = await createImageBitmap(file);
    const size = fit(picture.width, picture.height, SIDE * 2);
    canvas.width = size.w;
    canvas.height = size.h;
    ctx.drawImage(picture, 0, 0, size.w, size.h);
    picture.close();
    return toJpeg(canvas);
  }
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  try {
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    const ready = until(v, 'loadeddata', 8000);
    v.src = url;
    v.load();
    await ready;
    const size = fit(v.videoWidth, v.videoHeight, SIDE);
    // A recording straight from the browser may not know its length.
    const known = Number.isFinite(v.duration) && v.duration > 0;
    const at = known ? MOMENTS.map((m) => m * v.duration) : [0];
    canvas.width = size.w * Math.min(COLS, at.length);
    canvas.height = size.h * Math.ceil(at.length / COLS);
    let drawn = 0;
    for (const [i, time] of at.entries()) {
      try {
        if (known) {
          const there = until(v, 'seeked', 3000);
          v.currentTime = time;
          await there;
        }
      } catch {
        // This phone can't jump there: what is drawn already is better than nothing.
        break;
      }
      ctx.drawImage(v, (i % COLS) * size.w, Math.floor(i / COLS) * size.h, size.w, size.h);
      drawn++;
    }
    return drawn > 0 ? await toJpeg(canvas) : null;
  } finally {
    v.removeAttribute('src');
    v.load();
    URL.revokeObjectURL(url);
  }
}

/** What this video shows right now, as base64 JPEG. */
export function stillOf(video: HTMLVideoElement): string | null {
  if (!video.videoWidth) return null;
  const size = fit(video.videoWidth, video.videoHeight, SIDE * 1.5);
  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, size.w, size.h);
  return canvas.toDataURL('image/jpeg', 0.7).split(',')[1] ?? null;
}
