import { describe, expect, it } from 'vitest';
import {
  compressVideo,
  isFastStart,
  planVideo,
  targetSize,
  type VideoFacts,
} from './compressVideo';

const facts = (over: Partial<VideoFacts> = {}): VideoFacts => ({
  mp4: true,
  codec: 'avc',
  audioCodec: 'aac',
  width: 1280,
  height: 720,
  bytes: 4_500_000, // 30 s → 1.2 Mbps
  duration: 30,
  fastStart: true,
  ...over,
});

describe('planVideo', () => {
  it('keeps a lean 720p H.264 MP4 that already starts with its index', () => {
    expect(planVideo(facts())).toBe('keep');
  });

  it('only moves the index to the front when that is all that is wrong', () => {
    expect(planVideo(facts({ fastStart: false }))).toBe('remux');
  });

  it('re-encodes a camera file (1080p, high bitrate)', () => {
    expect(planVideo(facts({ width: 1920, height: 1080, bytes: 22_500_000 }))).toBe('transcode');
  });

  it('re-encodes a 720p file whose bitrate is too high for slow networks', () => {
    expect(planVideo(facts({ bytes: 9_000_000 }))).toBe('transcode');
  });

  it('re-encodes HEVC, MOV-only codecs, WebM and odd audio', () => {
    expect(planVideo(facts({ codec: 'hevc' }))).toBe('transcode');
    expect(planVideo(facts({ mp4: false, codec: 'vp9' }))).toBe('transcode');
    expect(planVideo(facts({ audioCodec: 'opus' }))).toBe('transcode');
  });

  it('accepts a silent video', () => {
    expect(planVideo(facts({ audioCodec: null }))).toBe('keep');
  });

  it('re-encodes when the duration is unknown', () => {
    expect(planVideo(facts({ duration: 0 }))).toBe('transcode');
  });
});

describe('targetSize', () => {
  it('scales the shorter side down to 720', () => {
    expect(targetSize(1920, 1080)).toEqual({ width: 1280, height: 720 });
    expect(targetSize(3840, 2160)).toEqual({ width: 1280, height: 720 });
  });

  it('never upscales', () => {
    expect(targetSize(854, 480)).toEqual({ width: 854, height: 480 });
  });

  it('keeps both sides even', () => {
    const s = targetSize(1918, 1081);
    expect(s.width % 2).toBe(0);
    expect(s.height % 2).toBe(0);
    expect(s.height).toBe(720);
  });
});

/** Top-level MP4 boxes: [type, size]. */
function mp4(boxes: [string, number][]): Blob {
  const parts = boxes.map(([type, size]) => {
    const b = new Uint8Array(size);
    new DataView(b.buffer).setUint32(0, size);
    for (let i = 0; i < 4; i++) b[4 + i] = type.charCodeAt(i);
    return b;
  });
  return new Blob(parts);
}

describe('isFastStart', () => {
  it('is true when moov comes before mdat', async () => {
    await expect(
      isFastStart(
        mp4([
          ['ftyp', 24],
          ['moov', 200],
          ['mdat', 1000],
        ]),
      ),
    ).resolves.toBe(true);
  });

  it('is false when mdat comes first (phone recordings)', async () => {
    await expect(
      isFastStart(
        mp4([
          ['ftyp', 24],
          ['free', 8],
          ['mdat', 1000],
          ['moov', 200],
        ]),
      ),
    ).resolves.toBe(false);
  });

  it('is false for a file that is not an MP4', async () => {
    await expect(
      isFastStart(new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0])])),
    ).resolves.toBe(false);
  });
});

describe('compressVideo', () => {
  it('gives up (null) where the browser has no WebCodecs, so the original is uploaded', async () => {
    // jsdom has no VideoEncoder.
    await expect(compressVideo(new Blob(['x'], { type: 'video/mp4' }))).resolves.toBeNull();
  });
});
