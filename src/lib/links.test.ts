import { describe, expect, it } from 'vitest';
import { buildPersonalLink, inviterLabel, parseLaunchParams, resolvePublicBase } from './links';

const AD = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';

describe('parseLaunchParams', () => {
  it('reads the current personal link format', () => {
    const p = parseLaunchParams(`?r=gqq2xa&v=2&ad=${AD}`);
    expect(p.refPhone).toBe('01012345678');
    expect(p.adId).toBe(AD);
    expect(p.adminRequested).toBe(false);
  });

  it('keeps old parameter names working', () => {
    const p = parseLaunchParams('?ref=01112345678&n=سارة&root=447440454592&title=عرض&admin=1');
    expect(p.refPhone).toBe('01112345678');
    expect(p.refName).toBe('سارة');
    expect(p.adminPhone).toBe('447440454592');
    expect(p.title).toBe('عرض');
    expect(p.adminRequested).toBe(true);
  });

  it('ignores malformed values', () => {
    const p = parseLaunchParams('?r=!!&ad=not-a-uuid&a=12');
    expect(p).toMatchObject({ refPhone: null, adId: null, adminPhone: null });
  });
});

describe('links', () => {
  it('builds the personal link', () => {
    expect(buildPersonalLink('https://x.dev/app/', '01012345678')).toBe(
      'https://x.dev/app/?r=gqq2xa&v=2',
    );
    expect(buildPersonalLink('https://x.dev/', '01012345678', AD)).toBe(
      `https://x.dev/?r=gqq2xa&v=2&ad=${AD}`,
    );
  });

  it('round-trips through parseLaunchParams', () => {
    const url = new URL(buildPersonalLink('https://x.dev/', '01587654321', AD));
    expect(parseLaunchParams(url.search)).toMatchObject({ refPhone: '01587654321', adId: AD });
  });

  it('picks the first web base and strips query/hash', () => {
    expect(resolvePublicBase(['', 'capacitor://localhost', 'https://a.dev/x/?q=1#h'])).toBe(
      'https://a.dev/x/',
    );
    expect(resolvePublicBase([null, undefined])).toBeNull();
  });

  it('formats the inviter label', () => {
    expect(inviterLabel({ refPhone: '01012345678', refName: 'منى' })).toBe('منى (01012345678)');
    expect(inviterLabel({ refPhone: '01012345678', refName: '' })).toBe('01012345678');
    expect(inviterLabel({ refPhone: null, refName: 'x' })).toBeNull();
  });
});
