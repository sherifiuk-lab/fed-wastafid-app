import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';
import { ApiError } from './errors';
import { mediaUploadUrl, putMediaFile } from './media';
import type { Database } from '@/types/database';

export type Visibility = 'public' | 'followers' | 'private';

const authorSchema = z.object({
  id: z.string(),
  name: z.string(),
  avatar: z.string().default(''),
  governorate: z.string().default(''),
  following: z.boolean(),
  follows_me: z.boolean(),
  advertiser: z.boolean().default(false),
});

const postSchema = z.object({
  id: z.string(),
  body: z.string(),
  bg: z.string().nullable(),
  mood: z.string().nullable(),
  visibility: z.enum(['public', 'followers', 'private']),
  /** One photo ('' = none; every post before the photo update). */
  image: z.string().default(''),
  image_w: z.coerce.number().default(0),
  image_h: z.coerce.number().default(0),
  /** A video on TikTok, YouTube, Facebook or Instagram ('' = none). */
  link: z.string().default(''),
  /** A story posted as a reel: shown tall (9:16), opens full screen. */
  reel: z
    .object({
      url: z.string(),
      type: z.enum(['image', 'video']),
      poster: z.string().default(''),
    })
    .nullable()
    .default(null),
  created_at: z.string(),
  edited: z.boolean().default(false),
  mine: z.boolean(),
  hidden: z.boolean().default(false),
  question: z.string().nullable().default(null),
  /** Mine only: when it will be deleted for its age, once I was told. */
  goes_at: z.string().nullable().default(null),
  author: authorSchema,
  likes: z.coerce.number(),
  loves: z.coerce.number(),
  reads: z.coerce.number(),
  /** «شاهدها»: every time the post came into view on someone's screen. */
  views: z.coerce.number().default(0),
  /** A saved piece of a broadcast: what the broadcast had reached when it was posted. */
  live: z
    .object({
      viewers: z.coerce.number().default(0),
      taps: z.coerce.number().default(0),
      comments: z.coerce.number().default(0),
      shares: z.coerce.number().default(0),
    })
    .nullable()
    .default(null),
  /** How many members shared it. */
  shares: z.coerce.number().default(0),
  comments: z.coerce.number(),
  liked: z.boolean(),
  loved: z.boolean(),
  read: z.boolean(),
  my_reaction: z.string().nullable().default(null),
  reaction_counts: z.record(z.string(), z.coerce.number()).default({}),
  reactors: z.array(z.string()).default([]),
  reactors_count: z.coerce.number().default(0),
  top_comment: z
    .object({
      id: z.string(),
      body: z.string(),
      author: z.string(),
      author_id: z.string(),
      avatar: z.string().default(''),
    })
    .nullable()
    .default(null),
});
export type Post = z.infer<typeof postSchema>;

const commentSchema = z.object({
  id: z.string(),
  parent_id: z.string().nullable(),
  body: z.string(),
  created_at: z.string(),
  author: authorSchema.omit({ advertiser: true }),
  is_author: z.boolean(),
  mine: z.boolean(),
  can_delete: z.boolean(),
  likes: z.coerce.number(),
  liked: z.boolean(),
  my_reaction: z.string().nullable().default(null),
  kinds: z.array(z.string()).default([]),
  edited: z.boolean().default(false),
  /** «رد خاص»: only its writer, the one it answers and the post's writer see it. */
  private: z.boolean().default(false),
});
export type PostComment = z.infer<typeof commentSchema>;

const detailSchema = postSchema.extend({ thread: z.array(commentSchema) });
export type PostDetail = z.infer<typeof detailSchema>;

const feedSchema = z.object({ today: z.coerce.number(), items: z.array(postSchema) });
export type FeedPage = z.infer<typeof feedSchema>;
export type FeedScope = 'all' | 'following' | 'mine';
export const FEED_PAGE = 20;

const personSchema = authorSchema.omit({ advertiser: true }).extend({
  me: z.boolean().default(false),
  kinds: z.array(z.string()).default([]),
  /** Sharers: how many times, the last one, and with which apps (null = not mine to see). */
  times: z.coerce.number().default(0),
  last_at: z.string().nullable().default(null),
  apps: z.record(z.string(), z.coerce.number()).nullable().default(null),
});
export type PostPerson = z.infer<typeof personSchema>;

const questionSchema = z
  .object({
    id: z.string(),
    body: z.string(),
    answers: z.coerce.number(),
    answered: z.boolean(),
    faces: z.array(authorSchema.omit({ advertiser: true })),
  })
  .nullable();
export type DailyQuestion = NonNullable<z.infer<typeof questionSchema>>;

type Fns = Database['public']['Functions'];
/** A typed RPC call; the zod schemas below check what comes back. */
const rpc = <K extends keyof Fns>(name: K, args: Fns[K]['Args']) =>
  call(getSupabase().rpc(name, args));

export async function getFeed(
  phone: string,
  opts: { scope?: FeedScope; author?: string; before?: string },
): Promise<FeedPage> {
  return feedSchema.parse(
    await rpc('posts_feed', {
      p_phone: phone,
      p_scope: opts.scope ?? 'all',
      ...(opts.author ? { p_author: opts.author } : {}),
      ...(opts.before ? { p_before: opts.before } : {}),
      p_limit: FEED_PAGE,
    }),
  );
}

/** «مثبّتة»: up to 3 posts the admin pinned to the top of «الكل», newest pin first. */
export async function getPinnedPosts(phone: string): Promise<Post[]> {
  return z.array(postSchema).parse(await rpc('posts_pinned', { p_phone: phone }));
}

export interface PostDraft {
  body: string;
  visibility: Visibility;
  bg: string | null;
  mood: string | null;
  question?: string | null;
  /** An uploaded photo (uploadPostPhoto) and its size; new posts only. */
  image?: { url: string; w: number; h: number } | null;
  /** A video link (lib/videoLink.ts); new posts only. */
  link?: string | null;
}

export async function createPost(phone: string, d: PostDraft): Promise<Post> {
  if (d.link) {
    return postSchema.parse(
      await rpc('post_create_link', {
        p_phone: phone,
        p_link: d.link,
        p_body: d.body,
        p_visibility: d.visibility,
        ...(d.mood ? { p_mood: d.mood } : {}),
        ...(d.question ? { p_question: d.question } : {}),
      }),
    );
  }
  // Words only: the first call, which every database version has.
  if (d.image) {
    return postSchema.parse(
      await rpc('post_create_v2', {
        p_phone: phone,
        p_body: d.body,
        p_visibility: d.visibility,
        ...(d.mood ? { p_mood: d.mood } : {}),
        ...(d.question ? { p_question: d.question } : {}),
        p_image: d.image.url,
        p_image_w: d.image.w,
        p_image_h: d.image.h,
      }),
    );
  }
  return postSchema.parse(
    await rpc('post_create', {
      p_phone: phone,
      p_body: d.body,
      p_visibility: d.visibility,
      ...(d.bg ? { p_bg: d.bg } : {}),
      ...(d.mood ? { p_mood: d.mood } : {}),
      ...(d.question ? { p_question: d.question } : {}),
    }),
  );
}

export async function updatePost(phone: string, id: string, d: PostDraft): Promise<Post> {
  return postSchema.parse(
    await rpc('post_update', {
      p_phone: phone,
      p_post: id,
      p_body: d.body,
      p_visibility: d.visibility,
      ...(d.bg ? { p_bg: d.bg } : {}),
      ...(d.mood ? { p_mood: d.mood } : {}),
    }),
  );
}

/**
 * Uploads a post photo (a JPEG) with a one-time path from the database, like ad files: to R2
 * through the upload endpoint, or Supabase Storage when none is set (dev, tests).
 */
export async function uploadPostPhoto(phone: string, photo: Blob): Promise<string> {
  const supabase = getSupabase();
  const path = await rpc('request_post_photo', { p_phone: phone });
  if (!path) throw new ApiError('upload-ticket-missing');
  if (mediaUploadUrl()) return putMediaFile(path, photo);
  const { error } = await supabase.storage.from('ads').upload(path, photo, {
    contentType: 'image/jpeg',
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) throw new ApiError(error.message);
  return supabase.storage.from('ads').getPublicUrl(path).data.publicUrl;
}

export async function deletePost(phone: string, id: string): Promise<void> {
  await rpc('post_delete', { p_phone: phone, p_post: id });
}

export type ReactionKind = 'like' | 'love' | 'haha' | 'wow' | 'sad' | 'pray';

export async function reactToPost(
  phone: string,
  id: string,
  kind: ReactionKind,
  on: boolean,
): Promise<Post> {
  return postSchema.parse(
    await rpc('post_react', { p_phone: phone, p_post: id, p_kind: kind, p_on: on }),
  );
}

export async function markPostRead(phone: string, id: string): Promise<Post> {
  return postSchema.parse(await rpc('post_mark_read', { p_phone: phone, p_post: id }));
}

/** Sends the views counted on this device ({ id: times }); answers each post's new total. */
export async function addPostViews(
  phone: string,
  views: Record<string, number>,
): Promise<Record<string, number>> {
  return z
    .record(z.string(), z.coerce.number())
    .parse(await rpc('post_views_add', { p_phone: phone, p_views: views }));
}

export async function getPostDetail(phone: string, id: string): Promise<PostDetail> {
  return detailSchema.parse(await rpc('post_detail', { p_phone: phone, p_post: id }));
}

export async function addComment(
  phone: string,
  id: string,
  body: string,
  parent?: string | null,
  privately = false,
): Promise<PostDetail> {
  // A private reply needs the newer call; everything else keeps the first one.
  if (privately && parent) {
    return detailSchema.parse(
      await rpc('post_comment_v2', {
        p_phone: phone,
        p_post: id,
        p_body: body,
        p_parent: parent,
        p_private: true,
      }),
    );
  }
  return detailSchema.parse(
    await rpc('post_comment', {
      p_phone: phone,
      p_post: id,
      p_body: body,
      ...(parent ? { p_parent: parent } : {}),
    }),
  );
}

export async function deleteComment(phone: string, id: string): Promise<void> {
  await rpc('comment_delete', { p_phone: phone, p_comment: id });
}

export async function reactToComment(
  phone: string,
  id: string,
  kind: ReactionKind,
  on: boolean,
): Promise<void> {
  await rpc('comment_react', { p_phone: phone, p_comment: id, p_kind: kind, p_on: on });
}

export async function updateComment(phone: string, id: string, body: string): Promise<PostDetail> {
  return detailSchema.parse(
    await rpc('comment_update', { p_phone: phone, p_comment: id, p_body: body }),
  );
}

export async function getPostPeople(
  phone: string,
  id: string,
  kind: 'reactions' | 'reads' | 'shares',
): Promise<PostPerson[]> {
  return z
    .array(personSchema)
    .parse(await rpc('post_people', { p_phone: phone, p_post: id, p_kind: kind }));
}

export async function reportPost(
  phone: string,
  target: { post?: string; comment?: string },
  reason: string,
): Promise<void> {
  await rpc('post_report', {
    p_phone: phone,
    ...(target.post ? { p_post: target.post } : {}),
    ...(target.comment ? { p_comment: target.comment } : {}),
    p_reason: reason,
  });
}

export async function getDailyQuestion(phone: string): Promise<DailyQuestion | null> {
  return questionSchema.parse(await rpc('daily_question', { p_phone: phone }));
}

// Admin -------------------------------------------------------------------------------------

const adminSchema = z.object({
  posts: z.array(
    z.object({
      id: z.string(),
      body: z.string(),
      bg: z.string().nullable(),
      image: z.string().nullable().default(''),
      link: z.string().nullable().default(''),
      visibility: z.string(),
      created_at: z.string(),
      hidden: z.boolean(),
      pinned: z.boolean().default(false),
      author: z.string(),
      phone: z.string(),
      reports: z.coerce.number(),
      reasons: z.array(z.string()).default([]),
    }),
  ),
  comments: z.array(
    z.object({
      id: z.string(),
      post_id: z.string(),
      body: z.string(),
      created_at: z.string(),
      hidden: z.boolean(),
      author: z.string(),
      phone: z.string(),
      reports: z.coerce.number(),
    }),
  ),
});
export type AdminPosts = z.infer<typeof adminSchema>;

export type AdminPostsFilter = 'reported' | 'recent' | 'hidden' | 'pinned';
/** Most posts the admin may pin at once (admin_pin_post refuses more). */
export const MAX_PINNED = 3;

export async function getAdminPosts(filter: AdminPostsFilter): Promise<AdminPosts> {
  return adminSchema.parse(await rpc('admin_posts', { p_filter: filter }));
}

export async function adminHidePost(id: string, hide: boolean): Promise<void> {
  await rpc('admin_hide_post', { p_post: id, p_hide: hide });
}

export async function adminPinPost(id: string, pin: boolean): Promise<{ count: number }> {
  return z
    .object({ count: z.coerce.number() })
    .parse(await rpc('admin_pin_post', { p_post: id, p_pin: pin }));
}

const adminInfoSchema = z.object({
  pinned: z.boolean(),
  kept: z.boolean(),
  hidden: z.boolean(),
  media: z.boolean(),
  public: z.boolean(),
  reports: z.coerce.number(),
  phone: z.string(),
  name: z.string(),
});

/** What the admin's ⋯ needs to know about one post. */
export async function getAdminPostInfo(id: string): Promise<z.infer<typeof adminInfoSchema>> {
  return adminInfoSchema.parse(await rpc('admin_post_info', { p_post: id }));
}

/** Kept: the media cleanup never deletes it. */
export async function adminKeepPost(id: string, keep: boolean): Promise<void> {
  await rpc('admin_keep_post', { p_post: id, p_keep: keep });
}

export async function adminDeletePost(id: string): Promise<void> {
  await rpc('admin_delete_post', { p_post: id });
}

const liveCommentsSchema = z.array(
  z.object({
    id: z.coerce.number(),
    member: z.string(),
    name: z.string(),
    avatar: z.string().default(''),
    body: z.string(),
  }),
);
/** What people wrote during the broadcast this post was cut from. */
export async function getClipComments(phone: string, post: string) {
  return liveCommentsSchema.parse(
    await rpc('live_clip_comments', { p_phone: phone, p_post: post }),
  );
}

/** Posts one member may make in a day; 0 = no limit. */
export interface PostLimits {
  photos: number;
  videos: number;
  texts: number;
}
const LIMIT_KEYS: Record<keyof PostLimits, [key: string, fallback: number]> = {
  photos: ['khawater_max_photos', 30],
  videos: ['khawater_max_videos', 15],
  texts: ['khawater_max_texts', 0],
};

export async function getPostLimits(): Promise<PostLimits> {
  const rows = await call(
    getSupabase()
      .from('settings')
      .select('key, value')
      .in(
        'key',
        Object.values(LIMIT_KEYS).map(([key]) => key),
      ),
  );
  const read = (k: keyof PostLimits) => {
    const [key, fallback] = LIMIT_KEYS[k];
    const n = Number(rows?.find((r) => r.key === key)?.value ?? fallback);
    return Number.isFinite(n) ? n : fallback;
  };
  return { photos: read('photos'), videos: read('videos'), texts: read('texts') };
}

export async function savePostLimits(v: PostLimits): Promise<void> {
  const rows = (Object.keys(LIMIT_KEYS) as (keyof PostLimits)[]).map((k) => ({
    key: LIMIT_KEYS[k][0],
    value: v[k],
  }));
  await call(getSupabase().from('settings').upsert(rows, { onConflict: 'key' }));
}

/** Throws the reason when the member has used up today's posts of this kind: asked before uploading. */
export async function checkPostLimit(
  phone: string,
  kind: 'text' | 'photo' | 'video',
): Promise<void> {
  await rpc('khawater_can', { p_phone: phone, p_kind: kind });
}

export async function adminHideComment(id: string, hide: boolean): Promise<void> {
  await rpc('admin_hide_comment', { p_comment: id, p_hide: hide });
}

const questionsSchema = z.object({
  today: z.object({ id: z.string(), body: z.string(), answers: z.coerce.number() }).nullable(),
  items: z.array(
    z.object({
      id: z.string(),
      body: z.string(),
      active: z.boolean(),
      show_on: z.string().nullable(),
      in_days: z.number().nullable(),
      answers: z.coerce.number(),
    }),
  ),
});
export type AdminQuestions = z.infer<typeof questionsSchema>;
export type AdminQuestion = AdminQuestions['items'][number];

export async function getAdminQuestions(): Promise<AdminQuestions> {
  return questionsSchema.parse(await rpc('admin_daily_questions', {}));
}

/** New (no id) or edited question; show_on = one day (YYYY-MM-DD) or null for its turn. */
export async function saveQuestion(q: {
  id: string | null;
  body: string;
  active: boolean;
  show_on: string | null;
}): Promise<AdminQuestions> {
  return questionsSchema.parse(
    await rpc('admin_save_question', {
      // A new question has no id yet: the database takes null.
      p_id: q.id as string,
      p_body: q.body,
      p_active: q.active,
      ...(q.show_on ? { p_show_on: q.show_on } : {}),
    }),
  );
}

export async function deleteQuestion(id: string): Promise<AdminQuestions> {
  return questionsSchema.parse(await rpc('admin_delete_question', { p_id: id }));
}

export async function skipQuestion(): Promise<AdminQuestions> {
  return questionsSchema.parse(await rpc('admin_skip_question', {}));
}

/** The picture a link preview shows for a public post ('' = none yet, or not public). */
export async function getSharePicture(id: string): Promise<string> {
  const card = z
    .object({ image: z.string().default('') })
    .nullable()
    .parse(await rpc('post_share_card', { p_post: id }));
  return card?.image ?? '';
}

/** My words-only post: save the picture of it (uploaded like a photo) for link previews. */
export async function setSharePicture(phone: string, id: string, url: string): Promise<void> {
  await rpc('post_set_share_image', { p_phone: phone, p_post: id, p_url: url });
}
