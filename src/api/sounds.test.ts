import { describe, expect, it, vi } from 'vitest';
import { soundFile, soundLine, type Sound } from './sounds';

const sound: Sound = {
  id: 'a',
  title: 'قافلة الصحرا',
  artist: 'Kevin MacLeod',
  category: 'arabic',
  url: 'https://rontab.com/sounds/tabuk.m4a',
  duration_ms: 60_000,
  credit: 'Tabuk – Kevin MacLeod (CC BY 4.0)',
};

describe('sounds', () => {
  it('names whose sound it is, as the licence asks', () => {
    expect(soundLine(sound)).toBe('🎵 Tabuk – Kevin MacLeod (CC BY 4.0)');
  });
  it("keeps the admin's own note out of it", () => {
    expect(soundLine({ ...sound, artist: '', credit: 'بإذن من فلان' })).toBe('🎵 قافلة الصحرا');
  });
  it('reads a file of the bucket through the site, and others where they are', () => {
    vi.stubEnv('VITE_MEDIA_UPLOAD_URL', 'https://rontab.com/api/media/upload');
    const path = 'admin/0f8fad5b-d9cb-469f-a165-70867728950e.mp3';
    expect(soundFile(`https://media.rontab.com/${path}`)).toBe(
      `https://rontab.com/api/media/file?path=${path}`,
    );
    expect(soundFile(sound.url)).toBe(sound.url);
    vi.unstubAllEnvs();
  });
});
