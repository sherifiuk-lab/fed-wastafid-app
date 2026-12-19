import { describe, expect, it } from 'vitest';
import { avatarBigSide } from '@/lib/image';
import { shouldMovePhoto } from './usePhotoMove';

const NOW = Date.parse('2026-12-19T12:00:00Z');

describe('moving an old photo to files', () => {
  it('moves a base64 photo when it was not tried in the last day', () => {
    expect(shouldMovePhoto('data:image/jpeg;base64,AAAA', 0, NOW)).toBe(true);
    expect(shouldMovePhoto('data:image/jpeg;base64,AAAA', NOW - 3600_000, NOW)).toBe(false);
    expect(shouldMovePhoto('data:image/jpeg;base64,AAAA', NOW - 25 * 3600_000, NOW)).toBe(true);
  });
  it('leaves a file address or no photo alone', () => {
    expect(shouldMovePhoto('https://media.example/members/a.webp', 0, NOW)).toBe(false);
    expect(shouldMovePhoto('', 0, NOW)).toBe(false);
  });
  it('makes the big copy 512px, never bigger than the picture', () => {
    expect(avatarBigSide(3000, 4000)).toBe(512);
    expect(avatarBigSide(300, 200)).toBe(200);
  });
});
