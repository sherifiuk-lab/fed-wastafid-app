import { compressVideo, type CompressOptions } from './compressVideo';

const MAX_SIDE = 1600;
/** A video this big is refused before anything else (a long 4K clip). */
export const MAX_SOURCE_VIDEO_BYTES = 500 * 1024 * 1024;
/** A video the browser couldn't make lighter goes up as it is only up to this size. */
export const MAX_UNSHRUNK_VIDEO_BYTES = 15 * 1024 * 1024;

export interface PreparedUpload {
  blob: Blob;
  extension: string;
  mediaType: 'image' | 'video';
}

export type UploadProblemKind =
  'badFile' | 'tooBig' | 'tooBigUnshrunk' | 'badVideo' | 'portraitVideo';

export class UploadProblem extends Error {
  readonly kind: UploadProblemKind;

  constructor(kind: UploadProblemKind) {
    super(kind);
    this.kind = kind;
  }
}

const VIDEO_EXT: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  ogv: 'video/ogg',
  '3gp': 'video/3gpp',
};

/**
 * Large photos are scaled to 1600 px JPEG before upload. Videos are made lighter in the browser
 * (720p H.264, ~1.2 Mbps, index at the start: compressVideo.ts); where the browser can't, the
 * original goes up as it is, up to 15 MB. `shrink` reports progress and can cancel (then
 * CompressCanceled is thrown).
 */
export async function prepareAdUpload(
  file: File,
  shrink: CompressOptions = {},
): Promise<PreparedUpload> {
  const ext = (file.name.split('.').pop() ?? '').toLowerCase();
  const isVideo = file.type.startsWith('video/') || ext in VIDEO_EXT;
  if (isVideo) {
    if (file.size > MAX_SOURCE_VIDEO_BYTES) throw new UploadProblem('tooBig');
    const lighter = await compressVideo(file, shrink);
    if (lighter && lighter.plan !== 'keep') {
      return { blob: lighter.blob, extension: 'mp4', mediaType: 'video' };
    }
    if (!lighter && file.size > MAX_UNSHRUNK_VIDEO_BYTES) {
      throw new UploadProblem('tooBigUnshrunk');
    }
    const type = file.type.startsWith('video/') ? file.type : (VIDEO_EXT[ext] ?? 'video/mp4');
    return { blob: new Blob([file], { type }), extension: ext || 'mp4', mediaType: 'video' };
  }
  if (!file.type.startsWith('image/')) throw new UploadProblem('badFile');
  if (file.type === 'image/gif') return { blob: file, extension: 'gif', mediaType: 'image' };

  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (
      scale === 1 &&
      file.size < 1.5 * 1024 * 1024 &&
      /^image\/(jpeg|png|webp)$/.test(file.type)
    ) {
      return {
        blob: file,
        extension: file.type.split('/')[1] === 'jpeg' ? 'jpg' : (file.type.split('/')[1] ?? 'jpg'),
        mediaType: 'image',
      };
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', 0.85);
    });
    if (!blob) throw new UploadProblem('badFile');
    return { blob, extension: 'jpg', mediaType: 'image' };
  } finally {
    bitmap.close();
  }
}

/** Formats that phones (especially Android) often can't play; MP4 (H.264) and WebM are safe. */
export const RISKY_VIDEO_EXT = new Set(['mov', 'mkv', '3gp', 'ogv']);

/** A video taller than it is wide (a phone held upright): it does not fit the ad frame. */
export function isPortrait(width: number, height: number): boolean {
  return width > 0 && height > width * 1.02;
}

export interface VideoProbe {
  /** The browser could decode the picture (unknown after the timeout counts as yes). */
  ok: boolean;
  width: number;
  height: number;
}

/**
 * Reads a video's size and whether this browser can decode it (picture, not just sound). A video
 * that won't play on the admin's own device will fail for many members too, e.g. iPhone HEVC.
 */
export function probeVideo(blob: Blob, timeoutMs = 8000): Promise<VideoProbe> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const v = document.createElement('video');
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      const result = { ok, width: v.videoWidth, height: v.videoHeight };
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(url);
      resolve(result);
    };
    // Unknown after the timeout (slow device): let the upload go ahead.
    const timer = window.setTimeout(() => {
      done(true);
    }, timeoutMs);
    v.muted = true;
    v.preload = 'metadata';
    v.addEventListener('loadeddata', () => {
      done(v.videoWidth > 0);
    });
    v.addEventListener('loadedmetadata', () => {
      if (v.videoWidth === 0) done(false);
    });
    v.addEventListener('error', () => {
      done(false);
    });
    v.src = url;
  });
}

/** Throws when the video can't play here, or is upright (portrait). */
export async function checkVideo(blob: Blob): Promise<void> {
  const probe = await probeVideo(blob);
  if (!probe.ok) throw new UploadProblem('badVideo');
  if (isPortrait(probe.width, probe.height)) throw new UploadProblem('portraitVideo');
}

/** Posters are at most this wide (a phone screen's width of a 16:9 frame). */
export const POSTER_MAX_WIDTH = 640;

/** Poster size for a video of width×height: at most 640 px wide, same shape, even numbers. */
export function posterSize(
  width: number,
  height: number,
): { width: number; height: number } | null {
  if (!(width > 0 && height > 0)) return null;
  const scale = Math.min(1, POSTER_MAX_WIDTH / width);
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { width: even(width), height: even(height) };
}

/** Where the poster is taken: 1 s in (first frames are often black), or a quarter of a short clip. */
export function posterTime(duration: number): number {
  return Number.isFinite(duration) && duration > 0 ? Math.min(1, duration / 4) : 0;
}

/**
 * Takes one frame of the video as a JPEG (the ad's poster, shown before the first frame
 * arrives on members' phones). Uses the browser's own <video> and <canvas>, so it works
 * wherever the video plays, the Android app's WebView included. Null when it can't.
 */
export function capturePoster(blob: Blob, timeoutMs = 8000): Promise<Blob | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const v = document.createElement('video');
    let settled = false;
    const done = (result: Blob | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(url);
      resolve(result);
    };
    const timer = window.setTimeout(() => {
      done(null);
    }, timeoutMs);
    const draw = () => {
      const size = posterSize(v.videoWidth, v.videoHeight);
      const canvas = document.createElement('canvas');
      const ctx = size ? canvas.getContext('2d') : null;
      if (!size || !ctx) {
        done(null);
        return;
      }
      canvas.width = size.width;
      canvas.height = size.height;
      try {
        ctx.drawImage(v, 0, 0, size.width, size.height);
        canvas.toBlob(done, 'image/jpeg', 0.75);
      } catch {
        done(null);
      }
    };
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.addEventListener('error', () => {
      done(null);
    });
    v.addEventListener(
      'loadeddata',
      () => {
        const at = posterTime(v.duration);
        if (at === 0) {
          draw();
          return;
        }
        v.addEventListener('seeked', draw, { once: true });
        v.currentTime = at;
      },
      { once: true },
    );
    v.src = url;
  });
}

/**
 * Captures and uploads the poster of a video that is about to be published. A poster is a
 * nicety: any failure gives '' (no poster) and the ad is saved anyway.
 */
export async function uploadPoster(
  video: Blob,
  upload: (file: Blob, extension: string) => Promise<string>,
  capture: (video: Blob) => Promise<Blob | null> = capturePoster,
): Promise<string> {
  const picture = await capture(video).catch(() => null);
  if (!picture) return '';
  try {
    return await upload(picture, 'jpg');
  } catch {
    return '';
  }
}
