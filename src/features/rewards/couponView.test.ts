import { describe, expect, it } from 'vitest';
import type { Coupon } from '@/api/engagement';
import {
  couponsForGovernorate,
  hoursLeft,
  isLowStock,
  soldPercent,
  sortCoupons,
} from './couponView';

const NOW = Date.parse('2026-12-04T12:00:00Z');
const c = (id: string, extra: Partial<Coupon> = {}): Coupon => ({
  id,
  title: id,
  description: '',
  points_cost: 10,
  quantity: 25,
  remaining: 25,
  expires_at: null,
  governorate: '',
  created_at: '2026-12-01T00:00:00Z',
  mine: false,
  advertiser: null,
  ...extra,
});

describe('coupon helpers', () => {
  it('flags low stock at 20% or less, never when sold out', () => {
    expect(isLowStock(c('a', { remaining: 5 }))).toBe(true);
    expect(isLowStock(c('a', { remaining: 6 }))).toBe(false);
    expect(isLowStock(c('a', { remaining: 0 }))).toBe(false);
  });

  it('counts the hours left only inside 48 hours', () => {
    expect(hoursLeft({ expires_at: '2026-12-04T15:30:00Z' }, NOW)).toBe(4);
    expect(hoursLeft({ expires_at: '2026-12-10T00:00:00Z' }, NOW)).toBeNull();
    expect(hoursLeft({ expires_at: '2026-12-04T11:00:00Z' }, NOW)).toBeNull();
    expect(hoursLeft({ expires_at: null }, NOW)).toBeNull();
  });

  it('shows how much of the stock is gone', () => {
    expect(soldPercent(c('a', { remaining: 23 }))).toBe(8);
    expect(soldPercent(c('a', { quantity: 0, remaining: 0 }))).toBe(0);
  });

  it('shows a member only their governorate and all of Egypt', () => {
    const list = [
      c('all'),
      c('aswan', { governorate: 'أسوان' }),
      c('giza', { governorate: 'الجيزة' }),
    ];
    expect(couponsForGovernorate(list, 'أسوان').map((x) => x.id)).toEqual(['all', 'aswan']);
    expect(couponsForGovernorate(list, '').map((x) => x.id)).toEqual(['all', 'aswan', 'giza']);
  });

  it('sorts by newest, price, end date and popularity', () => {
    const list = [
      c('old', {
        created_at: '2026-11-01T00:00:00Z',
        points_cost: 5,
        remaining: 1,
        expires_at: '2026-12-20T00:00:00Z',
      }),
      c('new', {
        created_at: '2026-12-03T00:00:00Z',
        points_cost: 30,
        remaining: 20,
        expires_at: '2026-12-06T00:00:00Z',
      }),
      c('open', { created_at: '2026-12-02T00:00:00Z', points_cost: 15, remaining: 10 }),
    ];
    const ids = (s: Parameters<typeof sortCoupons>[1]) => sortCoupons(list, s).map((x) => x.id);
    expect(ids('newest')).toEqual(['new', 'open', 'old']);
    expect(ids('cheapest')).toEqual(['old', 'open', 'new']);
    expect(ids('ending')).toEqual(['new', 'old', 'open']);
    expect(ids('popular')).toEqual(['old', 'open', 'new']);
  });
});
