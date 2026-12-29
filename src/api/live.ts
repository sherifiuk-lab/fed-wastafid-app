import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';
import { ApiError } from './errors';
import { mediaUploadUrl } from './media';
import type { Database } from '@/types/database';

/** «البث المباشر»: the database says who may; functions/api/live talks to Cloudflare Realtime. */

type Fns = Database['public']['Functions'];
const rpc = <K extends keyof Fns>(name: K, args: Fns[K]['Args']) =>
  call(getSupabase().rpc(name, args));

const hostSchema = z.object({
  id: z.string(),
  name: z.string(),
  avatar: z.string().default(''),
});

const nowSchema = z.object({
  can_host: z.boolean(),
  minutes: z.coerce.number(),
  streams: z.array(
    z.object({
      id: z.string(),
      title: z.string().default(''),
      viewers: z.coerce.number(),
      host: hostSchema,
    }),
  ),
});
export type LiveNow = z.infer<typeof nowSchema>;

export async function getLiveNow(phone: string): Promise<LiveNow> {
  return nowSchema.parse(await rpc('live_now', { p_phone: phone }));
}

const startSchema = z.object({ id: z.string(), ticket: z.string() });
export async function startLive(phone: string, title: string) {
  return startSchema.parse(await rpc('live_start', { p_phone: phone, p_title: title }));
}

export async function hostTicket(phone: string, id: string): Promise<string> {
  return z.string().parse(await rpc('live_host_ticket', { p_phone: phone, p_stream: id }));
}

const joinSchema = z.object({
  ticket: z.string(),
  title: z.string().default(''),
  rev: z.coerce.number(),
  host: hostSchema,
});
export type LiveJoin = z.infer<typeof joinSchema>;
export async function joinLive(phone: string, id: string): Promise<LiveJoin> {
  return joinSchema.parse(await rpc('live_join', { p_phone: phone, p_stream: id }));
}

const commentSchema = z.object({
  id: z.coerce.number(),
  body: z.string(),
  mine: z.boolean(),
  host: z.boolean(),
  member: z.string(),
  name: z.string(),
});
export type LiveComment = z.infer<typeof commentSchema>;

const stateSchema = z.object({
  status: z.enum(['preparing', 'live', 'ended', 'kicked']),
  ended_by: z.enum(['host', 'admin', 'limit', 'lost']).nullish(),
  rev: z.coerce.number().default(0),
  viewers: z.coerce.number().default(0),
  peak: z.coerce.number().default(0),
  left: z.coerce.number().default(0),
  comments: z.array(commentSchema).default([]),
  hidden: z.array(z.coerce.number()).default([]),
});
export type LiveState = z.infer<typeof stateSchema>;
export async function getLiveState(phone: string, id: string, after: number): Promise<LiveState> {
  return stateSchema.parse(
    await rpc('live_state', { p_phone: phone, p_stream: id, p_after: after }),
  );
}

export async function sendLiveComment(phone: string, id: string, body: string): Promise<void> {
  await rpc('live_comment', { p_phone: phone, p_stream: id, p_body: body });
}
export async function hideLiveComment(phone: string, comment: number): Promise<void> {
  await rpc('live_hide_comment', { p_phone: phone, p_comment: comment });
}
export async function kickFromLive(phone: string, id: string, member: string): Promise<void> {
  await rpc('live_kick', { p_phone: phone, p_stream: id, p_member: member });
}
export async function reportLive(phone: string, id: string, reason: string): Promise<void> {
  await rpc('live_report', { p_phone: phone, p_stream: id, p_reason: reason });
}
export async function endLive(phone: string, id: string): Promise<void> {
  await rpc('live_end', { p_phone: phone, p_stream: id });
}

/** Posts one recorded piece of my broadcast to «خواطر» as a reel. */
export async function createLiveClip(
  phone: string,
  id: string,
  clip: { url: string; poster: string; width: number; height: number },
): Promise<void> {
  await rpc('live_clip', {
    p_phone: phone,
    p_stream: id,
    p_url: clip.url,
    p_w: clip.width,
    p_h: clip.height,
    p_poster: clip.poster,
  });
}

/** One call to functions/api/live, next to the upload endpoint (the app is on another origin). */
export async function liveCall(
  action: 'publish' | 'watch' | 'answer' | 'close' | 'status',
  body?: unknown,
): Promise<Record<string, unknown>> {
  const url = new URL(`/api/live/${action}`, mediaUploadUrl() || window.location.origin);
  let res: Response;
  try {
    res = await fetch(
      url.toString(),
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          },
    );
  } catch {
    throw new ApiError('', 'network');
  }
  const out = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !out) throw new ApiError(typeof out?.error === 'string' ? out.error : '');
  return out;
}

const adminSchema = z.object({
  on: z.boolean(),
  minutes: z.coerce.number(),
  viewers: z.coerce.number(),
  month_used: z.coerce.number(),
  month_max: z.coerce.number(),
  streams: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      host: z.string(),
      phone: z.string(),
      status: z.string(),
      created_at: z.string(),
      viewers: z.coerce.number(),
      peak: z.coerce.number(),
      length: z.coerce.number().nullable(),
      reports: z.coerce.number(),
    }),
  ),
});
export type AdminLive = z.infer<typeof adminSchema>;
export async function getAdminLive(): Promise<AdminLive> {
  return adminSchema.parse(await call(getSupabase().rpc('admin_live')));
}
export async function setAdminLive(on: boolean, minutes: number, viewers: number): Promise<void> {
  await rpc('admin_live_set', { p_on: on, p_minutes: minutes, p_viewers: viewers });
}
/** Ends it for everyone, then cuts the video at Cloudflare (best effort: it is over anyway). */
export async function stopLive(id: string): Promise<void> {
  const ticket = z.string().parse(await rpc('admin_live_stop', { p_stream: id }));
  await liveCall('close', { ticket }).catch(() => undefined);
}
/** The Cloudflare secrets that are not set yet, by name; empty when all is well. */
export async function liveMissing(): Promise<string[]> {
  return z.object({ missing: z.array(z.string()).default([]) }).parse(await liveCall('status'))
    .missing;
}
