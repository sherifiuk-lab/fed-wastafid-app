import { expect, test } from 'vitest';
import type { MemberNotification } from '@/api/notifications';
import { groupNotifications, pointsOf } from './group';

const n = (id: string, over: Partial<MemberNotification> = {}): MemberNotification => ({
  id,
  kind: 'system',
  title: id,
  body: '',
  created_at: '',
  read: false,
  category: 'system',
  ...over,
});
const actor = {
  id: 'm',
  name: 'سمر',
  avatar: '',
  governorate: '',
  following: false,
  follows_me: true,
};

test('the same kind becomes one line at the place of the newest; the rest stay', () => {
  const groups = groupNotifications([
    n('f1', { data: { follow: 'a' }, actor }),
    n('reply', { data: { post: 'p', comment: 'c' } }),
    n('ad1', { kind: 'ad_new' }),
    n('f2', { data: { follow: 'b' }, actor }),
    n('points', { kind: 'points', title: 'كسبت +5 نقاط' }),
    n('gift', { kind: 'points', title: '🎁 هدية التسجيل: +100 نقطة' }),
  ]);
  expect(groups.map((g) => [g.kind, g.items.map((x) => x.id)])).toEqual([
    ['follows', ['f1', 'f2']],
    [null, ['reply']],
    [null, ['ad1']],
    [null, ['points']],
    [null, ['gift']],
  ]);
  expect(pointsOf(n('x', { title: 'كسبت +12 نقطة' }))).toBe(12);
});
