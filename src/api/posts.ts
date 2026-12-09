import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';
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
  created_at: z.string(),
  edited: z.boolean().default(false),
  mine: z.boolean(),
  hidden: z.boolean().default(false),
  question: z.string().nullable().default(null),
  author: authorSchema,
  likes: z.coerce.number(),
  loves: z.coerce.number(),
  reads: z.coerce.number(),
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

export interface PostDraft {
  body: string;
  visibility: Visibility;
  bg: string | null;
  mood: string | null;
  question?: string | null;
}

export async function createPost(phone: string, d: PostDraft): Promise<Post> {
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

export async function getPostDetail(phone: string, id: string): Promise<PostDetail> {
  return detailSchema.parse(await rpc('post_detail', { p_phone: phone, p_post: id }));
}

export async function addComment(
  phone: string,
  id: string,
  body: string,
  parent?: string | null,
): Promise<PostDetail> {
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
  kind: 'reactions' | 'reads',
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
      visibility: z.string(),
      created_at: z.string(),
      hidden: z.boolean(),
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

export async function getAdminPosts(filter: 'reported' | 'recent' | 'hidden'): Promise<AdminPosts> {
  return adminSchema.parse(await rpc('admin_posts', { p_filter: filter }));
}

export async function adminHidePost(id: string, hide: boolean): Promise<void> {
  await rpc('admin_hide_post', { p_post: id, p_hide: hide });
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
