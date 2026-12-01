import { describe, expect, it } from 'vitest';
import {
  adKind,
  adTarget,
  isPlayableLink,
  linkKind,
  needsResolve,
  safeLink,
  socialEmbed,
  youTubeEmbedSrc,
  youTubeId,
} from './ads';

describe('ads', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ?t=3', 'dQw4w9WgXcQ'],
    ['https://youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/live/dQw4w9WgXcQ?si=x', 'dQw4w9WgXcQ'],
    // A "mix" playlist shared from the YouTube app: its first video.
    ['https://youtube.com/playlist?list=RD9YzG5nVc6sg&playnext=1&si=abc', '9YzG5nVc6sg'],
    ['https://x.supabase.co/storage/v1/object/public/ads/a.jpg', null],
  ])('youTubeId(%s)', (url, id) => {
    expect(youTubeId(url)).toBe(id);
  });

  it('builds YouTube players for videos and playlists', () => {
    expect(youTubeEmbedSrc('https://youtu.be/dQw4w9WgXcQ')).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?enablejsapi=1&playsinline=1&rel=0',
    );
    expect(youTubeEmbedSrc('https://www.youtube.com/playlist?list=PLabcdefghijk')).toBe(
      'https://www.youtube-nocookie.com/embed/videoseries?list=PLabcdefghijk&enablejsapi=1&playsinline=1&rel=0',
    );
  });

  it.each([
    [
      'https://www.tiktok.com/@shop/video/7300000000000000001?is_from_webapp=1',
      'tiktok',
      'https://www.tiktok.com/player/v1/7300000000000000001?music_info=1&description=1&rel=0',
    ],
    [
      'https://m.facebook.com/shop/videos/123456/',
      'facebook',
      'https://www.facebook.com/plugins/video.php?href=https%3A%2F%2Fwww.facebook.com%2Fshop%2Fvideos%2F123456%2F&show_text=false&width=560',
    ],
    [
      'https://www.facebook.com/reel/987654321',
      'facebook',
      'https://www.facebook.com/plugins/video.php?href=https%3A%2F%2Fwww.facebook.com%2Freel%2F987654321&show_text=false&width=560',
    ],
    [
      'https://www.facebook.com/shop/posts/pfbid0abc',
      'facebook',
      'https://www.facebook.com/plugins/post.php?href=https%3A%2F%2Fwww.facebook.com%2Fshop%2Fposts%2Fpfbid0abc&show_text=true&width=560',
    ],
    [
      'https://www.instagram.com/reels/C0deAbc_12/?igsh=x',
      'instagram',
      'https://www.instagram.com/reel/C0deAbc_12/embed/',
    ],
  ])('plays %s inline', (url, platform, src) => {
    expect(socialEmbed(url)).toEqual({ platform, src });
    expect(adKind({ url, mediaType: 'image' })).toBe('embed');
    expect(isPlayableLink(url)).toBe(true);
  });

  it('knows which share links must be followed first', () => {
    expect(needsResolve('https://vm.tiktok.com/ZMabc/')).toBe(true);
    expect(needsResolve('https://www.tiktok.com/t/ZTabc/')).toBe(true);
    expect(needsResolve('https://www.facebook.com/share/v/1AbC/')).toBe(true);
    expect(needsResolve('https://fb.watch/abc/')).toBe(true);
    expect(needsResolve('https://www.tiktok.com/@shop/video/7300000000000000001')).toBe(false);
    expect(adKind({ url: 'https://vm.tiktok.com/ZMabc/', mediaType: '' })).toBe('link');
    expect(adKind({ url: 'https://x.com/shop/status/1', mediaType: '' })).toBe('link');
    expect(isPlayableLink('https://x.com/shop/status/1')).toBe(false);
  });

  it('detects the media kind', () => {
    expect(adKind({ url: 'https://x/a.jpg', mediaType: 'image' })).toBe('image');
    expect(adKind({ url: 'https://x/a.MP4', mediaType: '' })).toBe('video');
    expect(adKind({ url: 'https://x/a', mediaType: 'video' })).toBe('video');
    expect(adKind({ url: 'https://youtu.be/dQw4w9WgXcQ', mediaType: '' })).toBe('youtube');
    // Saved by the old admin form as an "image": still a YouTube ad.
    expect(
      adKind({ url: 'https://youtube.com/playlist?list=RD9YzG5nVc6sg', mediaType: 'image' }),
    ).toBe('youtube');
  });

  it('opens the advertiser link, else the video page', () => {
    const yt = 'https://youtu.be/dQw4w9WgXcQ';
    expect(adTarget({ url: yt, link: '', mediaType: '' })).toBe(yt);
    expect(adTarget({ url: yt, link: 'https://shop.com', mediaType: '' })).toBe('https://shop.com');
    expect(adTarget({ url: 'https://x/a.jpg', link: '', mediaType: 'image' })).toBeNull();
  });

  it('labels external links', () => {
    expect(linkKind('https://www.facebook.com/page')).toBe('facebook');
    expect(linkKind('https://www.noon.com/egypt-en/x')).toBe('store');
    expect(linkKind('https://example.com/products/1')).toBe('store');
    expect(linkKind('https://example.com/')).toBe('web');
    expect(linkKind('not a url')).toBe('web');
  });

  it('only allows http(s) links', () => {
    expect(safeLink(' https://a.com ')).toBe('https://a.com');
    expect(safeLink('javascript:alert(1)')).toBeNull();
  });
});
