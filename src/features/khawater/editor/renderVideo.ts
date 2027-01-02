import type { InputAudioTrack } from 'mediabunny';
import {
  CompressCanceled,
  TARGET_AUDIO_BITRATE,
  TARGET_VIDEO_BITRATE,
  targetSize,
} from '@/features/admin/compressVideo';
import type { Trim } from './trim';
import { textLayer, type VideoText } from './videoText';

/**
 * Makes the edited video on the phone: the chosen part only, words drawn on every frame, and the
 * added sound mixed with the video's own. Only the result is uploaded, so the original may be far
 * bigger than an upload may be: it is read piece by piece, never whole.
 */

export interface VideoEdit {
  trim: Trim;
  texts: VideoText[];
  /** The added sound's file, as loaded; null: none. */
  sound: ArrayBuffer | null;
  /** 0 to 1. */
  soundVolume: number;
  videoVolume: number;
}

/** Phones record up to 60 or 120 pictures a second; this many are enough. */
const MAX_FPS = 30;
const RATE = 44_100;
/** The added sound goes down over the last moments instead of stopping dead. */
const FADE = 0.8;

export const canRender = (): boolean =>
  typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined';

type Mb = typeof import('mediabunny');

/** The chosen part of the video's own sound, decoded; the time is counted from the part's start. */
async function ownSound(
  mb: Mb,
  track: InputAudioTrack,
  { start, end }: Trim,
  ctx: BaseAudioContext,
): Promise<{ at: number; buffer: AudioBuffer }[]> {
  if (await track.canDecode()) {
    const out: { at: number; buffer: AudioBuffer }[] = [];
    for await (const b of new mb.AudioBufferSink(track).buffers(start, end)) {
      out.push({ at: b.timestamp - start, buffer: b.buffer });
    }
    return out;
  }
  // No AudioDecoder (iPhones before iOS 26): the part goes, as it is, into a small file of its own
  // that the browser's older decoder can read.
  const codec = await track.getCodec();
  if (!codec) throw new Error('unknown sound');
  const target = new mb.BufferTarget();
  const output = new mb.Output({
    format:
      codec === 'aac' || codec === 'mp3' ? new mb.Mp4OutputFormat() : new mb.WebMOutputFormat(),
    target,
  });
  const source = new mb.EncodedAudioPacketSource(codec);
  output.addAudioTrack(source);
  await output.start();
  const at = await copyPackets(mb, track, source, { start, end });
  await output.finalize();
  if (!target.buffer) throw new Error('no sound');
  return [{ at, buffer: await ctx.decodeAudioData(target.buffer) }];
}

/** Copies the packets of this part without touching them. Gives back where the first one falls. */
async function copyPackets(
  mb: Mb,
  track: InputAudioTrack,
  to: InstanceType<Mb['EncodedAudioPacketSource']>,
  { start, end }: Trim,
): Promise<number> {
  const sink = new mb.EncodedPacketSink(track);
  const config = await track.getDecoderConfig();
  const first = (await sink.getPacket(start)) ?? (await sink.getFirstPacket());
  let from: number | null = null;
  if (first) {
    for await (const p of sink.packets(first)) {
      if (p.timestamp >= end) break;
      if (p.timestamp < start - 0.001) continue;
      from ??= p.timestamp;
      await to.add(
        p.clone({ timestamp: p.timestamp - start }),
        config ? { decoderConfig: config } : undefined,
      );
    }
  }
  return (from ?? start) - start;
}

async function mixSound(
  mb: Mb,
  track: InputAudioTrack | null,
  edit: VideoEdit,
  length: number,
): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(length * RATE), RATE);
  const play = (buffer: AudioBuffer, gain: AudioNode, at: number, loop = false) => {
    const s = ctx.createBufferSource();
    s.buffer = buffer;
    s.loop = loop;
    s.connect(gain);
    s.start(Math.max(0, at), Math.max(0, -at));
  };
  if (track && edit.videoVolume > 0) {
    const gain = ctx.createGain();
    gain.gain.value = edit.videoVolume;
    gain.connect(ctx.destination);
    for (const { at, buffer } of await ownSound(mb, track, edit.trim, ctx)) play(buffer, gain, at);
  }
  if (edit.sound && edit.soundVolume > 0) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(edit.soundVolume, Math.max(0, length - FADE));
    gain.gain.linearRampToValueAtTime(0, length);
    gain.gain.value = edit.soundVolume;
    gain.connect(ctx.destination);
    // decodeAudioData takes the bytes away: a copy, so a second try still has them.
    play(await ctx.decodeAudioData(edit.sound.slice(0)), gain, 0, true);
  }
  return ctx.startRendering();
}

/**
 * Gives back the finished MP4, or null when this phone can't read or make it. Throws
 * CompressCanceled when the signal aborts.
 */
export async function renderVideo(
  file: Blob,
  edit: VideoEdit,
  { onProgress, signal }: { onProgress?: (part: number) => void; signal?: AbortSignal } = {},
): Promise<Blob | null> {
  if (!canRender()) return null;
  const stopped = () => {
    if (signal?.aborted) throw new CompressCanceled();
  };
  stopped();
  const mb = await import('mediabunny');
  const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(file) });
  const target = new mb.BufferTarget();
  const output = new mb.Output({
    format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
    target,
  });
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!video || !(await video.canDecode())) return null;
    const audio = await input.getPrimaryAudioTrack();
    const size = targetSize(await video.getDisplayWidth(), await video.getDisplayHeight());
    const quality = new mb.Quality({ bitrate: TARGET_VIDEO_BITRATE, bitrateMode: 'variable' });
    if (!(await mb.canEncodeVideo('avc', { ...size, quality }))) return null;

    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return null;
    const pictures = new mb.CanvasSource(canvas, { codec: 'avc', quality, keyFrameInterval: 2 });
    output.addVideoTrack(pictures);

    const { start, end } = edit.trim;
    const length = end - start;
    // The video's own sound alone, as phones record it, is copied as it is.
    const untouched =
      audio && !edit.sound && edit.videoVolume === 1 && (await audio.getCodec()) === 'aac';
    const mixed =
      !untouched && ((audio && edit.videoVolume > 0) || (edit.sound && edit.soundVolume > 0))
        ? await mixSound(mb, audio, edit, length)
        : null;
    stopped();
    if (untouched) {
      const source = new mb.EncodedAudioPacketSource('aac');
      output.addAudioTrack(source);
      await output.start();
      await copyPackets(mb, audio, source, edit.trim);
      source.close();
    } else if (mixed) {
      const sound = new mb.Quality({ bitrate: TARGET_AUDIO_BITRATE });
      const shape = { numberOfChannels: 2, sampleRate: RATE, quality: sound };
      if (!(await mb.canEncodeAudio('aac', shape))) {
        // Firefox, and iPhones before iOS 26, can't write AAC themselves.
        (await import('@mediabunny/aac-encoder')).registerAacEncoder();
      }
      const source = new mb.AudioBufferSource({ codec: 'aac', quality: sound });
      output.addAudioTrack(source);
      await output.start();
      await source.add(mixed);
      source.close();
    } else {
      await output.start();
    }

    const words = textLayer(edit.texts, size.width, size.height);
    let last = -1;
    for await (const sample of new mb.VideoSampleSink(video).samples(start, end)) {
      const at = Math.max(0, sample.timestamp - start);
      if (signal?.aborted || (last >= 0 && at - last < 1 / MAX_FPS - 0.004)) {
        sample.close();
        stopped();
        continue;
      }
      sample.draw(ctx, 0, 0, size.width, size.height);
      const shown = Math.max(1 / MAX_FPS, sample.duration);
      sample.close();
      if (words) ctx.drawImage(words, 0, 0);
      await pictures.add(at, Math.min(shown, Math.max(0.001, length - at)));
      last = at;
      onProgress?.(Math.min(1, at / length));
    }
    if (last < 0) return null;
    pictures.close();
    await output.finalize();
    return target.buffer ? new Blob([target.buffer], { type: 'video/mp4' }) : null;
  } catch (e) {
    if (output.state !== 'finalized') await output.cancel().catch(() => undefined);
    if (e instanceof CompressCanceled || signal?.aborted) throw new CompressCanceled();
    return null;
  } finally {
    input.dispose();
  }
}
