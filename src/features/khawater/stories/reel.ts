import type { Post } from '@/api/posts';
import type { StoryCard } from '@/api/stories';

export type Reel = NonNullable<Post['reel']>;

/** The post as one story, for the full-screen viewer. */
export function reelCard(post: Post, reel: Reel): StoryCard {
  return {
    key: `post-${post.id}`,
    pinned: false,
    author: { id: post.author.id, name: post.author.name, avatar: post.author.avatar },
    mine: post.mine,
    all_seen: true,
    items: [
      {
        id: post.id,
        url: reel.url,
        type: reel.type,
        poster: reel.poster,
        w: post.image_w,
        h: post.image_h,
        caption: post.body,
        created_at: post.created_at,
        expires_at: post.created_at,
        seen: true,
        pinned: false,
        post_id: post.id,
        views: null,
      },
    ],
  };
}
