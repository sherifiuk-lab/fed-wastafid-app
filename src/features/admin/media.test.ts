import { describe, expect, it, vi } from 'vitest';
import { isPortrait, posterSize, posterTime, uploadPoster } from './media';

describe('isPortrait', () => {
  it('blocks upright videos only', () => {
    expect(isPortrait(1080, 1920)).toBe(true);
    expect(isPortrait(1920, 1080)).toBe(false);
    expect(isPortrait(1000, 1000)).toBe(false);
    expect(isPortrait(1000, 1010)).toBe(false);
    expect(isPortrait(0, 0)).toBe(false);
  });
});

describe('posterSize', () => {
  it('scales wide videos down to 640 px, keeping the shape and even sizes', () => {
    expect(posterSize(1920, 1080)).toEqual({ width: 640, height: 360 });
    expect(posterSize(1280, 718)).toEqual({ width: 640, height: 360 });
  });

  it('never scales up, and gives nothing without a picture', () => {
    expect(posterSize(426, 240)).toEqual({ width: 426, height: 240 });
    expect(posterSize(0, 0)).toBeNull();
  });
});

describe('posterTime', () => {
  it('takes the frame at 1 s, or a quarter of a very short clip', () => {
    expect(posterTime(30)).toBe(1);
    expect(posterTime(2)).toBe(0.5);
    expect(posterTime(Number.NaN)).toBe(0);
    expect(posterTime(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('uploadPoster', () => {
  const video = new Blob(['v'], { type: 'video/mp4' });

  it('uploads the captured frame as a JPEG and returns its address', async () => {
    const picture = new Blob(['p'], { type: 'image/jpeg' });
    const upload = vi.fn(() => Promise.resolve('https://media.rontab.com/members/p.jpg'));
    await expect(uploadPoster(video, upload, () => Promise.resolve(picture))).resolves.toBe(
      'https://media.rontab.com/members/p.jpg',
    );
    expect(upload).toHaveBeenCalledWith(picture, 'jpg');
  });

  it('gives no poster, without failing the ad, when the frame or its upload fails', async () => {
    const upload = vi.fn(() => Promise.reject(new Error('offline')));
    await expect(uploadPoster(video, upload, () => Promise.resolve(null))).resolves.toBe('');
    expect(upload).not.toHaveBeenCalled();
    await expect(uploadPoster(video, upload, () => Promise.resolve(new Blob(['p'])))).resolves.toBe(
      '',
    );
    await expect(
      uploadPoster(video, upload, () => Promise.reject(new Error('decode'))),
    ).resolves.toBe('');
  });
});
