const MAX_SIDE = 1600;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export interface PreparedUpload {
  blob: Blob;
  extension: string;
  mediaType: 'image' | 'video';
}

export class UploadProblem extends Error {
  readonly kind: 'badFile' | 'tooBig' | 'badVideo';

  constructor(kind: 'badFile' | 'tooBig' | 'badVideo') {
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

/** Large photos are scaled to 1600 px JPEG before upload; videos go as they are (≤ 50 MB). */
export async function prepareAdUpload(file: File): Promise<PreparedUpload> {
  const ext = (file.name.split('.').pop() ?? '').toLowerCase();
  const isVideo = file.type.startsWith('video/') || ext in VIDEO_EXT;
  if (isVideo) {
    if (file.size > MAX_VIDEO_BYTES) throw new UploadProblem('tooBig');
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

/**
 * Whether this browser can decode the video (picture, not just sound). A video that won't
 * play on the admin's own device will fail for many members too, e.g. iPhone HEVC on Android.
 */
export function videoPlaysHere(blob: Blob, timeoutMs = 8000): Promise<boolean> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const v = document.createElement('video');
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(url);
      resolve(ok);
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
