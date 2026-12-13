import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { buildShareText } from './shareText';

const ad = {
  id: '3f2504e0-4f89-11d3-9a0c-0305e82c3301',
  url: 'https://x/a.jpg',
  link: '',
  mediaType: 'image' as const,
  title: 'خصم 50%',
  description: 'ع'.repeat(200),
  advertiser: null,
  category: null,
  governorate: '',
  createdAt: '',
  rewardId: null,
  couponId: null,
  poster: '',
};

describe('buildShareText', () => {
  it('builds the ad message with a short description and the ad link', () => {
    const text = buildShareText(i18n.t, 'https://fed.app/', '01012345678', ad);
    expect(text.startsWith('🔥 *خصم 50%*\n')).toBe(true);
    expect(text).toContain(`${'ع'.repeat(180)}…\n`);
    expect(text.endsWith(`👇 شوف التفاصيل:\nhttps://fed.app/?r=gqq2xa&v=2&ad=${ad.id}`)).toBe(true);
  });

  it('builds the plain invite', () => {
    expect(buildShareText(i18n.t, 'https://fed.app/', '01012345678', null)).toBe(
      '🎁 انضم معايا في (فيد واستفيد) للعروض والهدايا المجانية 👇\nhttps://fed.app/?r=gqq2xa&v=2',
    );
  });
});
