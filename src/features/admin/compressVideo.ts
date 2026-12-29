/**
 * Shrinks an ad video in the browser before upload: 720p H.264 at ~1.2 Mbps, AAC audio, with the
 * MP4 index (moov) at the start of the file so playback can begin before the download ends.
 *
 * A phone camera records 1080p/4K at 10–20 Mbps; on a 1.6 Mbps connection such a file stalls every
 * couple of seconds. The same picture at 720p/1.2 Mbps (≈1.35 Mbps with sound) keeps up with a
 * 1.6 Mbps (3G) connection.
 *
 * Uses WebCodecs (the phone's own hardware encoder) through Mediabunny, loaded only when an
 * advertiser actually uploads a video. When the browser can't do it, the caller uploads the
 * original file as before (with a lower size limit).
 */

/** The shorter side of the output picture, in pixels. */
export const TARGET_SHORT_SIDE = 720;
/** Video bitrate of the output, in bits per second. */
export const TARGET_VIDEO_BITRATE = 1_200_000;
/** Audio bitrate of the output, in bits per second. */
export const TARGET_AUDIO_BITRATE = 96_000;
/** A file already this lean (and H.264 in MP4, ≤ 720p) is left as it is. */
export const KEEP_MAX_BITRATE = 1_600_000;

export interface VideoFacts {
  /** True for an MP4/MOV (ISO BMFF) container. */
  mp4: boolean;
  /** The video codec, as Mediabunny names it ('avc' is H.264). */
  codec: string | null;
  /** The audio codec, or null when the video has no sound. */
  audioCodec: string | null;
  width: number;
  height: number;
  bytes: number;
  /** Seconds. */
  duration: number;
  /** The moov box comes before the media data. */
  fastStart: boolean;
}

/**
 * - `keep`: upload the file as it is.
 * - `remux`: same picture and sound, only the index moved to the start (fast, no re-encoding).
 * - `transcode`: re-encode to 720p / 1.2 Mbps.
 */
export type VideoPlan = 'keep' | 'remux' | 'transcode';

export function planVideo(f: VideoFacts): VideoPlan {
  const bitrate = f.duration > 0 ? (f.bytes * 8) / f.duration : Infinity;
  const shortSide = Math.min(f.width, f.height);
  const lean =
    f.mp4 &&
    f.codec === 'avc' &&
    (f.audioCodec === null || f.audioCodec === 'aac') &&
    shortSide > 0 &&
    shortSide <= TARGET_SHORT_SIDE &&
    bitrate <= KEEP_MAX_BITRATE;
  if (!lean) return 'transcode';
  return f.fastStart ? 'keep' : 'remux';
}

/** Output size: shorter side 720 (never upscaled), both sides even (H.264 needs that). */
export function targetSize(width: number, height: number): { width: number; height: number } {
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  const short = Math.min(width, height);
  const scale = short > TARGET_SHORT_SIDE ? TARGET_SHORT_SIDE / short : 1;
  return { width: even(width * scale), height: even(height * scale) };
}

/**
 * Whether an MP4/MOV file has its index (moov) before the media (mdat), read from the top-level
 * box headers only (a few small reads, not the whole file).
 */
export async function isFastStart(blob: Blob): Promise<boolean> {
  let offset = 0;
  for (let i = 0; i < 64 && offset + 8 <= blob.size; i++) {
    const head = new DataView(await blob.slice(offset, offset + 16).arrayBuffer());
    let size = head.getUint32(0);
    const type = String.fromCharCode(
      head.getUint8(4),
      head.getUint8(5),
      head.getUint8(6),
      head.getUint8(7),
    );
    if (type === 'moov') return true;
    if (type === 'mdat') return false;
    if (size === 1) {
      if (head.byteLength < 16) return false;
      size = Number(head.getBigUint64(8));
    } else if (size === 0) {
      return false; // box runs to the end of the file
    }
    if (size < 8) return false;
    offset += size;
  }
  return false;
}

export class CompressCanceled extends Error {
  constructor() {
    super('canceled');
  }
}

export interface CompressOptions {
  /** 0..1 while re-encoding. */
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
  /** Only move the index to the start; null for a file that would need re-encoding. */
  remuxOnly?: boolean;
}

export interface CompressResult {
  blob: Blob;
  plan: VideoPlan;
}

/**
 * Returns a lean MP4 of the video, or null when this browser can't read or encode it (the caller
 * then uploads the original). Throws CompressCanceled when the signal aborts.
 */
export async function compressVideo(
  file: Blob,
  { onProgress, signal, remuxOnly }: CompressOptions = {},
): Promise<CompressResult | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') return null;
  if (signal?.aborted) throw new CompressCanceled();

  const mb = await import('mediabunny');
  const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(file) });
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!video) return null;
    const audio = await input.getPrimaryAudioTrack();
    const format = await input.getFormat();
    const facts: VideoFacts = {
      mp4: format instanceof mb.IsobmffInputFormat,
      codec: await video.getCodec(),
      audioCodec: audio ? await audio.getCodec() : null,
      width: await video.getDisplayWidth(),
      height: await video.getDisplayHeight(),
      bytes: file.size,
      duration: await input.computeDuration(),
      fastStart: false,
    };
    facts.fastStart = facts.mp4 ? await isFastStart(file) : false;
    const plan = planVideo(facts);
    if (plan === 'keep') return { blob: file, plan };
    if (plan === 'transcode' && remuxOnly) return null;

    const size = targetSize(facts.width, facts.height);
    const videoQuality = new mb.Quality({ bitrate: TARGET_VIDEO_BITRATE, bitrateMode: 'variable' });
    const audioQuality = new mb.Quality({ bitrate: TARGET_AUDIO_BITRATE });
    if (plan === 'transcode') {
      const canVideo = await mb.canEncodeVideo('avc', { ...size, quality: videoQuality });
      // AAC sound (what phones record) is copied as it is; anything else must be re-encoded.
      const canAudio =
        !audio ||
        facts.audioCodec === 'aac' ||
        (await mb.canEncodeAudio('aac', { quality: audioQuality }));
      if (!canVideo || !canAudio) return null;
    }

    const target = new mb.BufferTarget();
    const output = new mb.Output({
      format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
      target,
    });
    const conversion = await mb.Conversion.init({
      input,
      output,
      tracks: 'primary',
      video:
        plan === 'transcode'
          ? { codec: 'avc', ...size, fit: 'fill', quality: videoQuality, keyFrameInterval: 2 }
          : {},
      audio:
        plan === 'transcode' && facts.audioCodec !== 'aac'
          ? { codec: 'aac', quality: audioQuality, numberOfChannels: 2, sampleRate: 44100 }
          : {},
      showWarnings: false,
    });
    if (!conversion.isValid) return null;

    const abort = () => {
      void conversion.cancel();
    };
    signal?.addEventListener('abort', abort);
    if (onProgress) {
      onProgress(0);
      conversion.onProgress = (p) => {
        onProgress(Math.min(1, Math.max(0, p)));
      };
    }
    try {
      await conversion.execute();
    } catch (e) {
      if (signal?.aborted || e instanceof mb.ConversionCanceledError) throw new CompressCanceled();
      return null;
    } finally {
      signal?.removeEventListener('abort', abort);
    }
    if (!target.buffer) return null;
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    // Re-encoding can't make a file bigger than the one we started from worth uploading.
    if (plan === 'transcode' && blob.size >= file.size && facts.mp4 && facts.codec === 'avc') {
      return facts.fastStart ? { blob: file, plan: 'keep' } : { blob, plan };
    }
    return { blob, plan };
  } catch (e) {
    if (e instanceof CompressCanceled) throw e;
    return null;
  } finally {
    input.dispose();
  }
}
