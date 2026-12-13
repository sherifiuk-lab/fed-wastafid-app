import { describe, expect, it } from 'vitest';
import { videoPreload } from './videoPreload';

describe('videoPreload', () => {
  it('downloads the ad on screen, only the start of the next one, and nothing else', () => {
    expect(videoPreload({ current: true, playing: true, upNext: false })).toBe('auto');
    expect(videoPreload({ current: false, playing: true, upNext: true })).toBe('metadata');
    expect(videoPreload({ current: false, playing: true, upNext: false })).toBe('none');
  });

  it('keeps the current video to its start while the strip is off screen', () => {
    expect(videoPreload({ current: true, playing: false, upNext: false })).toBe('none');
  });
});
