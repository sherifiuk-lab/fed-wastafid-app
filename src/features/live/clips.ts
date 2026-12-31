import { ApiError } from '@/api/errors';
import { createLiveClip } from '@/api/live';
import { uploadStoryFile } from '@/api/stories';
import { compressVideo } from '@/features/admin/compressVideo';
import { capturePoster, probeVideo } from '@/features/admin/media';

/**
 * «احفظ البث»: the host's phone records its own broadcast and posts it to «خواطر» as reels, one
 * every 40 MB (about 5 minutes). Cloudflare Realtime itself keeps nothing.
 */

/** The upload endpoint takes up to 50 MB: this leaves room for the last second. */
export const CLIP_BYTES = 40 * 1024 * 1024;
/** Shorter pieces (a camera turned twice, a broadcast ended at once) are not worth a post. */
export const CLIP_MIN_MS = 5000;

/** MP4 plays on every phone; WebM only where the browser can't record MP4. */
const TYPES = [
  'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01F,opus',
  'video/mp4',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function clipType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  return TYPES.find((x) => MediaRecorder.isTypeSupported(x)) ?? null;
}

export interface Recorder {
  /** Records this camera; one that was being recorded is closed as a piece of its own. */
  start: (media: MediaStream) => void;
  stop: () => void;
}

export function createRecorder(save: (piece: Blob) => void, maxBytes = CLIP_BYTES): Recorder {
  let now: MediaRecorder | null = null;
  const stop = () => {
    const r = now;
    now = null;
    if (r && r.state !== 'inactive') r.stop();
  };
  const start = (media: MediaStream) => {
    stop();
    const mimeType = clipType();
    if (!mimeType) return;
    const parts: Blob[] = [];
    let size = 0;
    const from = Date.now();
    try {
      const r = new MediaRecorder(media, {
        mimeType,
        videoBitsPerSecond: 1_000_000,
        audioBitsPerSecond: 64_000,
      });
      r.ondataavailable = (e) => {
        parts.push(e.data);
        size += e.data.size;
        if (now === r && size >= maxBytes) start(media);
      };
      r.onstop = () => {
        if (now === r) now = null;
        if (size > 0 && Date.now() - from >= CLIP_MIN_MS) {
          save(new Blob(parts, { type: mimeType.split(';')[0] ?? mimeType }));
        }
      };
      r.start(1000);
      now = r;
    } catch {
      // This phone can't record while it broadcasts: the broadcast matters more.
      now = null;
    }
  };
  return { start, stop };
}

/** Uploads one piece with a still picture and posts it; tries again when the network drops. */
export async function postClip(phone: string, stream: string, piece: Blob): Promise<void> {
  // The index goes to the start of the file so it plays at once; the picture is not re-encoded.
  const tidy = await compressVideo(piece, { remuxOnly: true }).catch(() => null);
  const blob = tidy?.blob ?? piece;
  const probe = await probeVideo(blob);
  const poster = await capturePoster(blob).catch(() => null);
  const again = async <T>(run: () => Promise<T>): Promise<T> => {
    for (let n = 0; ; n++) {
      try {
        return await run();
      } catch (e) {
        if (n >= 2 || (e instanceof ApiError && e.kind === 'refused')) throw e;
        await new Promise((r) => setTimeout(r, 3000 * (n + 1)));
      }
    }
  };
  const ext = blob.type.startsWith('video/webm') ? 'webm' : 'mp4';
  const url = await again(() => uploadStoryFile(phone, blob, ext));
  const still = poster ? await uploadStoryFile(phone, poster, 'jpg').catch(() => '') : '';
  await again(() =>
    createLiveClip(phone, stream, { url, poster: still, width: probe.width, height: probe.height }),
  );
}
