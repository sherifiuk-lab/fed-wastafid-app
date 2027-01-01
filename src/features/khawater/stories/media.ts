import { capturePoster, prepareAdUpload, probeVideo, UploadProblem } from '@/features/admin/media';

/** A story photo fits inside a phone screen at this size (portrait 9:16). */
export const STORY_MAX_W = 1080;
export const STORY_MAX_H = 1920;
/** Shown this long before the next one moves in; videos play to their end. */
export const STORY_IMAGE_MS = 5000;
/** A longer video is cut off here in the viewer. */
export const STORY_VIDEO_MAX_MS = 60_000;
export const STORY_CAPTION_MAX = 150;
/** The video types request_story_media() takes (others don't play on many phones). */
const STORY_VIDEO_EXT = new Set(['mp4', 'm4v', 'webm', 'mov']);

/** Scales (never enlarges) a picture to fit in STORY_MAX_W × STORY_MAX_H. */
export function storySize(w: number, h: number): { width: number; height: number } {
  if (w <= 0 || h <= 0) return { width: 0, height: 0 };
  const k = Math.min(1, STORY_MAX_W / w, STORY_MAX_H / h);
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

export interface PreparedStory {
  blob: Blob;
  ext: string;
  type: 'image' | 'video';
  width: number;
  height: number;
  /** Videos: a still frame for the card in the row (null when the browser can't take one). */
  poster: Blob | null;
}

async function toBlob(canvas: HTMLCanvasElement, type: string, q: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, q);
  });
}

/** WebP where the browser can write it (lighter), JPEG otherwise (old iPhones). */
async function encodePicture(canvas: HTMLCanvasElement): Promise<{ blob: Blob; ext: string }> {
  const webp = await toBlob(canvas, 'image/webp', 0.8);
  if (webp?.type === 'image/webp') return { blob: webp, ext: 'webp' };
  const jpeg = await toBlob(canvas, 'image/jpeg', 0.82);
  if (!jpeg) throw new UploadProblem('badFile');
  return { blob: jpeg, ext: 'jpg' };
}

async function preparePicture(file: File): Promise<PreparedStory> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new UploadProblem('badFile');
  }
  try {
    const size = storySize(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx || size.width === 0) throw new UploadProblem('badFile');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.drawImage(bitmap, 0, 0, size.width, size.height);
    const { blob, ext } = await encodePicture(canvas);
    return { blob, ext, type: 'image', ...size, poster: null };
  } finally {
    bitmap.close();
  }
}

/**
 * Makes a picked file ready for a story: photos are scaled and turned into WebP; videos are
 * made lighter in the browser like ads (compressVideo), upright ones included.
 */
export async function prepareStory(
  file: File,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<PreparedStory> {
  if (file.type.startsWith('image/')) {
    // A GIF would lose its movement on a canvas: it goes up as it is.
    if (file.type === 'image/gif') {
      const bitmap = await createImageBitmap(file).catch(() => null);
      if (!bitmap) throw new UploadProblem('badFile');
      const size = { width: bitmap.width, height: bitmap.height };
      bitmap.close();
      return { blob: file, ext: 'gif', type: 'image', ...size, poster: null };
    }
    return preparePicture(file);
  }
  const ready = await prepareAdUpload(file, {
    ...(onProgress ? { onProgress } : {}),
    ...(signal ? { signal } : {}),
  });
  if (ready.mediaType !== 'video') throw new UploadProblem('badFile');
  if (!STORY_VIDEO_EXT.has(ready.extension)) throw new UploadProblem('badVideo');
  return finishVideo(ready.blob, ready.extension);
}

/** A video file ready to go up: checked that it plays, with its size and a still picture. */
export async function finishVideo(blob: Blob, ext: string): Promise<PreparedStory> {
  const probe = await probeVideo(blob);
  if (!probe.ok) throw new UploadProblem('badVideo');
  const poster = await capturePoster(blob).catch(() => null);
  return { blob, ext, type: 'video', width: probe.width, height: probe.height, poster };
}

/** By its type, or by its name where the phone gives no type. */
export const isVideo = (file: File): boolean =>
  file.type ? file.type.startsWith('video/') : /\.(mp4|m4v|webm|mov|3gp|mkv)$/i.test(file.name);
