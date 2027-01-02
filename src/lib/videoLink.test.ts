import { describe, expect, it } from 'vitest';
import {
  cleanVideoLink,
  findVideoLink,
  isTallLink,
  sharedIn,
  videoPlayer,
  videoSite,
} from './videoLink';

const TT = 'https://www.tiktok.com/@koshary/video/7300000000000000001';

describe('a video link in «خواطر»', () => {
  it('is saved without what follows the member who copied it', () => {
    expect(cleanVideoLink(`${TT}?_r=1&_t=8abc&is_from_webapp=1`)).toBe(TT);
    expect(cleanVideoLink('http://www.instagram.com/reel/Cabc_1/?igsh=zzz')).toBe(
      'https://www.instagram.com/reel/Cabc_1/',
    );
    expect(cleanVideoLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=xyz')).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    );
    expect(cleanVideoLink('https://www.facebook.com/watch/?v=123&mibextid=q#x')).toBe(
      'https://www.facebook.com/watch/?v=123',
    );
    expect(cleanVideoLink('https://www.facebook.com/somepage')).toBeNull();
    expect(cleanVideoLink('https://example.com/a.mp4')).toBeNull();
  });

  it('is taken out of the words around it', () => {
    expect(findVideoLink(`شوفوا ده ${TT}?_r=1 تحفة`)).toEqual({ link: TT, rest: 'شوفوا ده تحفة' });
    expect(findVideoLink('https://vm.tiktok.com/ZMabc/.')?.link).toBe(
      'https://vm.tiktok.com/ZMabc/',
    );
    expect(findVideoLink('كلام https://example.com')).toBeNull();
  });

  it('comes from the phone’s share list', () => {
    const q = (o: Record<string, string>) => `?${new URLSearchParams(o).toString()}`;
    expect(
      sharedIn(q({ share_title: 'x', share_text: 'Check this out! https://vm.tiktok.com/ZMabc/' })),
    ).toEqual({ link: 'https://vm.tiktok.com/ZMabc/' });
    expect(sharedIn(q({ share_url: 'https://youtu.be/dQw4w9WgXcQ?si=1' }))).toEqual({
      link: 'https://youtu.be/dQw4w9WgXcQ',
    });
    expect(sharedIn(q({ share_text: 'كلمة حلوة' }))).toEqual({ body: 'كلمة حلوة' });
    expect(sharedIn('?r=abc&title=y')).toBeNull();
  });

  it('plays in its own site’s player', () => {
    expect(videoPlayer('https://youtu.be/dQw4w9WgXcQ', 390)).toContain('/embed/dQw4w9WgXcQ?');
    expect(videoPlayer(TT, 390)).toMatch(
      /^https:\/\/www\.tiktok\.com\/player\/v1\/73.*autoplay=1$/,
    );
    expect(videoPlayer('https://www.facebook.com/reel/98765/', 389.6)).toContain(
      'width=390&autoplay',
    );
    expect(videoPlayer('https://vm.tiktok.com/ZMabc/', 390)).toBeNull();
    expect(videoSite('https://vm.tiktok.com/ZMabc/')).toBe('tiktok');
    expect(videoSite('https://youtu.be/dQw4w9WgXcQ')).toBe('youtube');
    expect([TT, 'https://youtu.be/dQw4w9WgXcQ'].map(isTallLink)).toEqual([true, false]);
  });
});
