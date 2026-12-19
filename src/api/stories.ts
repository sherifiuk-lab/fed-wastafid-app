import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';
import { ApiError } from './errors';
import { storeTicketFile } from './media';
import type { Database } from '@/types/database';

/** «حالات»: photos and short videos every member sees for 24 hours above «خواطر». */

const itemSchema = z.object({
  id: z.string(),
  url: z.string(),
  type: z.enum(['image', 'video']),
  poster: z.string().default(''),
  w: z.coerce.number().default(0),
  h: z.coerce.number().default(0),
  caption: z.string().default(''),
  created_at: z.string(),
  expires_at: z.string(),
  seen: z.boolean().default(false),
  pinned: z.boolean().default(false),
  /** Its reel post in «خواطر» (null when the member didn't post it there). */
  post_id: z.string().nullable().default(null),
  /** Mine only: how many people saw it. */
  views: z.coerce.number().nullable().default(null),
});
export type StoryItem = z.infer<typeof itemSchema>;

const cardSchema = z.object({
  /** Unique in the row: one per member, or one per pinned story. */
  key: z.string().optional(),
  pinned: z.boolean().default(false),
  author: z.object({ id: z.string(), name: z.string(), avatar: z.string().default('') }),
  mine: z.boolean(),
  all_seen: z.boolean(),
  items: z.array(itemSchema).min(1),
});
export type StoryCard = z.infer<typeof cardSchema>;
export const cardKey = (c: StoryCard): string => c.key ?? `m-${c.author.id}`;

const viewersSchema = z.object({
  count: z.coerce.number(),
  people: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      avatar: z.string().default(''),
      seen_at: z.string(),
    }),
  ),
});
export type StoryViewers = z.infer<typeof viewersSchema>;

type Fns = Database['public']['Functions'];
const rpc = <K extends keyof Fns>(name: K, args: Fns[K]['Args']) =>
  call(getSupabase().rpc(name, args));

export async function getStories(phone: string): Promise<StoryCard[]> {
  return z.array(cardSchema).parse(await rpc('stories_feed', { p_phone: phone }));
}

/** Uploads one story file with a one-time path from the database, like post photos. */
export async function uploadStoryFile(phone: string, file: Blob, ext: string): Promise<string> {
  const path = await rpc('request_story_media', { p_phone: phone, p_ext: ext });
  if (!path) throw new ApiError('upload-ticket-missing');
  return storeTicketFile(path, file);
}

export interface StoryDraft {
  url: string;
  type: 'image' | 'video';
  width: number;
  height: number;
  poster: string;
  caption: string;
  /** Also a reel post in «خواطر». */
  post: boolean;
}

export async function createStory(phone: string, d: StoryDraft): Promise<StoryItem> {
  return itemSchema.parse(
    await rpc('story_create', {
      p_phone: phone,
      p_url: d.url,
      p_type: d.type,
      p_w: Math.round(d.width),
      p_h: Math.round(d.height),
      p_poster: d.poster,
      p_caption: d.caption,
      p_post: d.post,
    }),
  );
}

export async function markStorySeen(phone: string, id: string): Promise<void> {
  await rpc('story_seen', { p_phone: phone, p_story: id });
}

export async function getStoryViewers(phone: string, id: string): Promise<StoryViewers> {
  return viewersSchema.parse(await rpc('story_viewers', { p_phone: phone, p_story: id }));
}

export async function deleteStory(phone: string, id: string): Promise<void> {
  await rpc('story_delete', { p_phone: phone, p_story: id });
}

export async function reportStory(phone: string, id: string, reason: string): Promise<void> {
  await rpc('story_report', { p_phone: phone, p_story: id, p_reason: reason });
}

const adminSchema = z.array(
  z.object({
    id: z.string(),
    url: z.string(),
    type: z.enum(['image', 'video']),
    poster: z.string().default(''),
    caption: z.string().default(''),
    created_at: z.string(),
    expires_at: z.string(),
    hidden: z.boolean(),
    pinned: z.boolean().default(false),
    author: z.string(),
    phone: z.string(),
    reports: z.coerce.number(),
    views: z.coerce.number(),
  }),
);
export type AdminStory = z.infer<typeof adminSchema>[number];
export type AdminStoriesFilter = 'reported' | 'recent' | 'hidden' | 'pinned';

export async function getAdminStories(filter: AdminStoriesFilter): Promise<AdminStory[]> {
  return adminSchema.parse(await rpc('admin_stories', { p_filter: filter }));
}

export async function adminHideStory(id: string, hide: boolean): Promise<void> {
  await rpc('admin_hide_story', { p_story: id, p_hide: hide });
}

const settingsSchema = z.object({
  hours: z.coerce.number(),
  pinned: z.coerce.number(),
  max_pinned: z.coerce.number().default(3),
});
export type StorySettings = z.infer<typeof settingsSchema>;
/** Longest a story may stay: 30 days. */
export const MAX_STORY_HOURS = 720;

export async function getStorySettings(): Promise<StorySettings> {
  return settingsSchema.parse(await rpc('admin_story_settings', {}));
}

export async function setStoryHours(hours: number): Promise<StorySettings> {
  return settingsSchema.parse(await rpc('admin_set_story_hours', { p_hours: hours }));
}

export async function adminPinStory(id: string, pin: boolean): Promise<StorySettings> {
  return settingsSchema.parse(await rpc('admin_pin_story', { p_story: id, p_pin: pin }));
}
