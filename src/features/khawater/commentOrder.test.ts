import { describe, expect, it } from 'vitest';
import type { PostComment } from '@/api/posts';
import { orderComments } from './commentOrder';

const c = (id: string, minute: number, more: Partial<PostComment> = {}): PostComment => ({
  id,
  parent_id: null,
  body: id,
  created_at: `2026-12-30T10:0${String(minute)}:00Z`,
  author: { id: 'x', name: 'x', avatar: '', governorate: '', following: false, follows_me: false },
  is_author: false,
  mine: false,
  can_delete: false,
  likes: 0,
  liked: false,
  my_reaction: null,
  kinds: [],
  edited: false,
  private: false,
  ...more,
});
const thread = [
  c('a', 1, { likes: 1 }),
  c('b', 2, { likes: 1, my_reaction: 'like' }),
  c('c', 3),
  c('d', 4),
  c('r1', 5, { parent_id: 'c' }),
  c('r2', 6, { parent_id: 'c' }),
];
const ids = (o: 'newest' | 'top' | 'all') => orderComments(thread, o).map((x) => x.id);

describe('orderComments', () => {
  it('newest first, replies left out', () => {
    expect(ids('newest')).toEqual(['d', 'c', 'b', 'a']);
  });
  it('most reactions and replies first, without my own reaction; ties newest first', () => {
    expect(ids('top')).toEqual(['c', 'a', 'd', 'b']);
  });
  it('all: as they were written', () => {
    expect(ids('all')).toEqual(['a', 'b', 'c', 'd']);
  });
});
