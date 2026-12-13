import { describe, expect, it } from 'vitest';
import type { Ad } from '@/api/home';
import { adsForGovernorate, adTabs, NEW_TAB, orderForTab } from './adOrder';

const NOW = Date.parse('2026-12-03T12:00:00Z');
const food = { id: 'food', name: 'مطاعم', color: '#c2410c' };
const shops = { id: 'shops', name: 'تجار', color: '#0f766e' };

const ad = (id: string, extra: Partial<Ad> = {}): Ad => ({
  id,
  url: `https://x.test/${id}.jpg`,
  link: '',
  mediaType: 'image',
  poster: '',
  title: id,
  description: '',
  advertiser: null,
  category: null,
  governorate: '',
  createdAt: '2026-11-01T00:00:00Z',
  rewardId: null,
  couponId: null,
  ...extra,
});

const ads = [
  ad('a', { category: shops }),
  ad('b', { category: food, createdAt: '2026-12-03T08:00:00Z' }),
  ad('c'),
  ad('d', { category: food }),
  ad('e', { category: food, governorate: 'الجيزة' }),
];

describe('adOrder', () => {
  it('keeps the governorate’s ads and all of Egypt’s', () => {
    expect(adsForGovernorate(ads, 'أسوان').map((a) => a.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(adsForGovernorate(ads, 'الجيزة')).toHaveLength(5);
    expect(adsForGovernorate(ads, '')).toHaveLength(5);
  });

  it('lists «جديد» first, then the fullest category', () => {
    expect(adTabs(ads, NOW, 'جديد')).toEqual([
      { id: NEW_TAB, name: 'جديد', color: null, count: 1 },
      { id: 'food', name: 'مطاعم', color: '#c2410c', count: 3 },
      { id: 'shops', name: 'تجار', color: '#0f766e', count: 1 },
    ]);
    expect(adTabs([ads[0] as Ad], NOW, 'جديد').map((t) => t.id)).toEqual(['shops']);
  });

  it('puts the tab’s ads first and keeps the rest in order', () => {
    expect(orderForTab(ads, 'food', NOW).map((a) => a.id)).toEqual(['b', 'd', 'e', 'a', 'c']);
    expect(orderForTab(ads, NEW_TAB, NOW).map((a) => a.id)).toEqual(['b', 'a', 'c', 'd', 'e']);
    expect(orderForTab(ads, null, NOW).map((a) => a.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});
