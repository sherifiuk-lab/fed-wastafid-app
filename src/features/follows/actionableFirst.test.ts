import { describe, expect, it } from 'vitest';
import { placeRows } from './actionableFirst';

const row = (id: string, following: boolean, follows_me: boolean, me = false) => ({
  id,
  following,
  follows_me,
  me,
});

describe('placeRows', () => {
  it('puts «رد المتابعة» first, then not followed, then followed, me last', () => {
    const rows = [
      row('me', false, false, true),
      row('followed', true, false),
      row('new1', false, false),
      row('back', false, true),
      row('new2', false, false),
    ];
    expect(placeRows([], rows)).toEqual(['back', 'new1', 'new2', 'followed', 'me']);
  });

  it('keeps placed rows where they are after a follow, and adds new pages after them', () => {
    const placed = ['back', 'new1'];
    const rows = [row('back', true, true), row('new1', true, false), row('back2', false, true)];
    expect(placeRows(placed, rows)).toEqual(['back', 'new1', 'back2']);
    expect(placeRows(placed, rows.slice(0, 2))).toBe(placed);
  });
});
