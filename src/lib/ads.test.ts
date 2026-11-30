import { describe, expect, it } from 'vitest';
import { adKind, linkKind, safeLink, youTubeId } from './ads';

describe('ads', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ?t=3', 'dQw4w9WgXcQ'],
    ['https://youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://x.supabase.co/storage/v1/object/public/ads/a.jpg', null],
  ])('youTubeId(%s)', (url, id) => {
    expect(youTubeId(url)).toBe(id);
  });

  it('detects the media kind', () => {
    expect(adKind({ url: 'https://x/a.jpg', mediaType: 'image' })).toBe('image');
    expect(adKind({ url: 'https://x/a.MP4', mediaType: '' })).toBe('video');
    expect(adKind({ url: 'https://x/a', mediaType: 'video' })).toBe('video');
    expect(adKind({ url: 'https://youtu.be/dQw4w9WgXcQ', mediaType: '' })).toBe('youtube');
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
