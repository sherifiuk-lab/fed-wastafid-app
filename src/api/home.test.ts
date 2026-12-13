import { describe, expect, it } from 'vitest';
import { adExtrasKey, withAdExtras, type FeedAd } from './home';

const ad = (over: Partial<FeedAd> = {}): FeedAd => ({
  id: 'a1',
  url: 'https://media.rontab.com/members/a.mp4',
  link: '',
  mediaType: 'video',
  title: 'عرض',
  description: '',
  advertiser: { id: 'm1', name: 'محل', governorate: '', avatar: '' },
  avatarPending: false,
  category: null,
  governorate: '',
  createdAt: '2026-12-01T00:00:00Z',
  rewardId: null,
  couponId: null,
  poster: '',
  ...over,
});

describe('adExtrasKey', () => {
  it('is empty when no photo is missing and no link needs following', () => {
    expect(adExtrasKey([ad(), ad({ id: 'a2', advertiser: null })])).toBe('');
  });

  it('names the advertisers whose photo is missing and the share links to follow', () => {
    const key = adExtrasKey([
      ad({ avatarPending: true }),
      ad({ id: 'a2', avatarPending: true }),
      ad({ id: 'a3', url: 'https://vm.tiktok.com/ZMabc/', advertiser: null }),
    ]);
    expect(key).toBe('m1|a3');
  });
});

describe('withAdExtras', () => {
  it('shows the feed as it is until the extras arrive', () => {
    const feed = [ad()];
    expect(withAdExtras(feed, undefined)).toEqual(feed);
  });

  it('fills in photos and followed links, and keeps untouched ads as the same objects', () => {
    const plain = ad({ id: 'a0', advertiser: null });
    const shared = ad({ id: 'a3', url: 'https://vm.tiktok.com/ZMabc/', advertiser: null });
    const withPhoto = ad({ avatarPending: true });
    const out = withAdExtras([plain, shared, withPhoto], {
      avatars: { m1: 'data:image/jpeg;base64,xx' },
      urls: { a3: 'https://www.tiktok.com/@shop/video/7300000000000000001' },
    });
    expect(out[0]).toBe(plain);
    expect(out[1]?.url).toBe('https://www.tiktok.com/@shop/video/7300000000000000001');
    expect(out[2]?.advertiser?.avatar).toBe('data:image/jpeg;base64,xx');
  });
});
