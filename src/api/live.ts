import { z } from 'zod';
import { call } from './call';
import { toItem } from './draws';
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
  /** False while only the admin sees broadcasts (live_on is off). */
  open: z.boolean().default(true),
  /** Broadcasts announced ahead. */
  plans: z
    .array(
      z.object({
        id: z.string(),
        title: z.string().default(''),
        starts_at: z.string(),
        host: hostSchema,
        mine: z.boolean(),
        can_cancel: z.boolean(),
        reminded: z.boolean(),
        waiting: z.coerce.number(),
      }),
    )
    .default([]),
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
  avatar: z.string().default(''),
});
export type LiveComment = z.infer<typeof commentSchema>;

const fanSchema = z.object({
  id: z.string(),
  name: z.string(),
  avatar: z.string().default(''),
  taps: z.coerce.number(),
  mine: z.boolean(),
});

const stateSchema = z.object({
  status: z.enum(['preparing', 'live', 'ended', 'kicked']),
  ended_by: z.enum(['host', 'admin', 'limit', 'lost']).nullish(),
  rev: z.coerce.number().default(0),
  viewers: z.coerce.number().default(0),
  peak: z.coerce.number().default(0),
  left: z.coerce.number().default(0),
  /** One line of text the host pinned. */
  note: z.string().default(''),
  /** How many of each so far. */
  reactions: z.record(z.string(), z.coerce.number()).default({}),
  /** The host's coupon, for sale during the broadcast. */
  coupon: z
    .object({
      id: z.string(),
      title: z.string(),
      points_cost: z.coerce.number(),
      remaining: z.coerce.number(),
      governorate: z.string().default(''),
      mine: z.boolean(),
    })
    .nullish(),
  /** The prize viewers can join; ready: its draw falls inside this broadcast;
   *  mark: another one means somebody joined or the draw moved. */
  prize: z
    .object({ id: z.string(), show: z.boolean(), ready: z.boolean(), mark: z.string().nullish() })
    .nullish(),
  /** Who tapped most: the first three. */
  fans: z.array(fanSchema).default([]),
  /** My taps, and the points this broadcast paid me. */
  mine: z
    .object({ taps: z.coerce.number(), points: z.coerce.number() })
    .default({ taps: 0, points: 0 }),
  /** How many viewers may talk with the host at once; 0 = none. */
  speak_max: z.coerce.number().default(0),
  /** Where I am with the microphone; none: I did not ask and was not invited. */
  speak: z.enum(['asked', 'allowed', 'invited', 'on']).nullish(),
  /** For the host: how many are asking to talk. */
  asks: z.coerce.number().default(0),
  speakers: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        avatar: z.string().default(''),
        rev: z.coerce.number(),
        mine: z.boolean(),
      }),
    )
    .default([]),
  /** Seconds until the coupon leaves the broadcast; none: no time was set. */
  coupon_left: z.coerce.number().nullish(),
  /** At `n` reactions the coupon called `title` comes out. */
  goal: z
    .object({
      n: z.coerce.number(),
      now: z.coerce.number(),
      done: z.boolean(),
      title: z.string(),
    })
    .nullish(),
  poll: z
    .object({
      id: z.string(),
      question: z.string(),
      options: z.array(z.string()),
      votes: z.array(z.coerce.number()),
      /** My choice, from 1. */
      mine: z.coerce.number().nullish(),
      open: z.boolean(),
    })
    .nullish(),
  /** For the host: the drawn prize can have its second round. */
  again: z.boolean().default(false),
  /** The draw on now is that second round. */
  second: z.boolean().default(false),
  /** For the host: coupons bought during this broadcast. */
  sold: z.coerce.number().default(0),
  gifted: z.boolean().default(false),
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

export type LiveSpeaker = LiveState['speakers'][number];

const fansSchema = z.object({
  fans: z.array(fanSchema),
  taps: z.coerce.number(),
  points: z.coerce.number(),
  /** Points from broadcasts today, and the most a day pays. */
  today: z.coerce.number(),
  cap: z.coerce.number(),
  /** Points for every per_taps taps and every per_minutes minutes; 0 = off. */
  like: z.coerce.number(),
  per_taps: z.coerce.number(),
  watch: z.coerce.number(),
  per_minutes: z.coerce.number(),
});
export async function getLiveFans(phone: string, id: string) {
  return fansSchema.parse(await rpc('live_fans', { p_phone: phone, p_stream: id }));
}

/** true asks the host to let me talk; false: never mind, no thanks, or I am done. */
export async function askToSpeak(phone: string, id: string, on: boolean): Promise<void> {
  await rpc('live_speak_ask', { p_phone: phone, p_stream: id, p_on: on });
}
/** The host lets somebody talk (or invites them), or takes the microphone away. */
export async function letSpeak(phone: string, id: string, member: string, yes: boolean) {
  await rpc('live_speak_host', { p_phone: phone, p_stream: id, p_member: member, p_yes: yes });
}
export async function speakTicket(phone: string, id: string): Promise<string> {
  return z.string().parse(await rpc('live_speak_ticket', { p_phone: phone, p_stream: id }));
}
export async function hearTicket(phone: string, id: string, member: string): Promise<string> {
  return z
    .string()
    .parse(await rpc('live_hear_ticket', { p_phone: phone, p_stream: id, p_member: member }));
}
const peopleSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    avatar: z.string().default(''),
    status: z.enum(['asked', 'allowed', 'invited', 'on', 'off']),
  }),
);
/** For the host: who asked to talk, then who else is watching now. */
export async function getSpeakList(phone: string, id: string) {
  return peopleSchema.parse(await rpc('live_speak_list', { p_phone: phone, p_stream: id }));
}

export type LiveCoupon = NonNullable<LiveState['coupon']>;
export type LivePlan = LiveNow['plans'][number];

export async function sendLiveReaction(phone: string, id: string, kind: string, n: number) {
  await rpc('live_react', { p_phone: phone, p_stream: id, p_kind: kind, p_n: n });
}
export async function pinLiveNote(phone: string, id: string, text: string): Promise<void> {
  await rpc('live_pin_note', { p_phone: phone, p_stream: id, p_text: text });
}
export async function pinLiveCoupon(phone: string, id: string, coupon: string | null) {
  // null takes it off; the generated types don't know a parameter may be null.
  await rpc('live_pin_coupon', { p_phone: phone, p_stream: id, p_coupon: coupon as string });
}
const myRewardsSchema = z.array(
  z.object({
    id: z.string(),
    title: z.string(),
    status: z.enum(['open', 'counting', 'drawn', 'cancelled']),
    joined: z.coerce.number(),
    min: z.coerce.number(),
    live_only: z.boolean().default(false),
  }),
);
/** The prizes I may pin to my broadcast. */
export async function getMyLiveRewards(phone: string) {
  return myRewardsSchema.parse(await rpc('live_my_rewards', { p_phone: phone }));
}
export async function pinLiveReward(phone: string, id: string, reward: string | null) {
  await rpc('live_pin_reward', { p_phone: phone, p_stream: id, p_reward: reward as string });
}
/** The draw on everyone's screen, with the video small in a corner. */
export async function showLiveDraw(phone: string, id: string, on: boolean): Promise<void> {
  await rpc('live_show_draw', { p_phone: phone, p_stream: id, p_on: on });
}
/** The host starts the draw now: ten seconds on everyone's screen, then the wheel. */
export async function startLiveDraw(phone: string, id: string): Promise<void> {
  await rpc('live_draw_now', { p_phone: phone, p_stream: id });
}
const liveDrawSchema = z.object({
  now: z.string(),
  item: z.unknown(),
  points: z.coerce.number().nullish(),
  /** The last three who joined, the newest first. */
  newest: z.array(z.string()),
});
/** The pinned prize as it is now; also runs its draw when its time has come. */
export async function getLiveDraw(phone: string, id: string) {
  const raw = liveDrawSchema
    .nullable()
    .parse(await rpc('live_draw', { p_phone: phone, p_stream: id }));
  return (
    raw && {
      clockOffset: Date.parse(raw.now) - Date.now(),
      item: toItem(raw.item),
      points: raw.points ?? null,
      newest: raw.newest,
    }
  );
}
/** The coupon leaves the broadcast after so many minutes; null: no time. */
export async function timeLiveCoupon(phone: string, id: string, minutes: number | null) {
  await rpc('live_coupon_timer', {
    p_phone: phone,
    p_stream: id,
    p_minutes: minutes as number,
  });
}
/** null takes the goal off. */
export async function setLiveGoal(
  phone: string,
  id: string,
  goal: { n: number; coupon: string } | null,
) {
  await rpc('live_goal', {
    p_phone: phone,
    p_stream: id,
    p_n: (goal?.n ?? null) as number,
    p_coupon: (goal?.coupon ?? null) as string,
  });
}
export type LivePoll = NonNullable<LiveState['poll']>;
export async function startLivePoll(
  phone: string,
  id: string,
  question: string,
  options: string[],
): Promise<void> {
  await rpc('live_poll', {
    p_phone: phone,
    p_stream: id,
    p_question: question,
    p_options: options,
  });
}
/** Counts my share of the broadcast. */
export async function sharedLive(phone: string, stream: string): Promise<void> {
  await rpc('live_shared', { p_phone: phone, p_stream: stream });
}

/** Shows a still of my broadcast to the check. `stop`: it was the second bad one, it is over. */
export async function lookAtLive(
  phone: string,
  stream: string,
  image: string,
): Promise<'ok' | 'warn' | 'stop'> {
  const ticket = await rpc('live_look_ticket', { p_phone: phone, p_stream: stream });
  if (!ticket) return 'ok';
  const { result } = await liveCall('look', { ticket, image });
  return result === 'warn' || result === 'stop' ? result : 'ok';
}

/** Takes the last question off everybody's screen, with its result. */
export async function removeLivePoll(phone: string, stream: string): Promise<void> {
  await rpc('live_poll_remove', { p_phone: phone, p_stream: stream });
}

export async function closeLivePoll(phone: string, id: string): Promise<void> {
  await rpc('live_poll_close', { p_phone: phone, p_stream: id });
}
export async function voteLivePoll(phone: string, poll: string, choice: number): Promise<void> {
  await rpc('live_poll_vote', { p_phone: phone, p_poll: poll, p_choice: choice });
}
/** The same prize again, for everyone who did not win it. */
export async function drawLiveAgain(phone: string, id: string): Promise<void> {
  await rpc('live_again', { p_phone: phone, p_stream: id });
}
/** The host's coupon, free, to the first `n` who tapped most; gives how many got it. */
export async function giftLiveFans(phone: string, id: string, coupon: string, n: number) {
  return z.coerce
    .number()
    .parse(await rpc('live_gift', { p_phone: phone, p_stream: id, p_coupon: coupon, p_n: n }));
}

const winnersSchema = z.array(z.object({ title: z.string(), names: z.array(z.string()) }));
const pastSchema = z.object({
  id: z.string(),
  title: z.string(),
  started_at: z.string(),
  seconds: z.coerce.number(),
  peak: z.coerce.number(),
  taps: z.coerce.number(),
  viewers: z.coerce.number(),
  sold: z.coerce.number(),
  winners: winnersSchema,
});
/** My past broadcasts, the newest first. */
export async function getMyLives(phone: string) {
  return z.array(pastSchema).parse(await rpc('live_history', { p_phone: phone }));
}
const summarySchema = pastSchema.extend({
  reactions: z.record(z.string(), z.coerce.number()),
  fans: z.array(fanSchema),
  can_gift: z.boolean(),
  sales: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      coupon: z.string(),
      points: z.coerce.number(),
      gift: z.boolean(),
      at: z.string(),
      used: z.boolean(),
    }),
  ),
  talked: z.array(z.string()),
  polls: z.array(
    z.object({
      question: z.string(),
      options: z.array(z.string()),
      votes: z.array(z.coerce.number()),
    }),
  ),
  comments_n: z.coerce.number(),
  comments: z.array(z.object({ id: z.coerce.number(), name: z.string(), body: z.string() })),
});
export async function getLiveSummary(phone: string, id: string) {
  return summarySchema.parse(await rpc('live_summary', { p_phone: phone, p_stream: id }));
}
const activitySchema = z.object({
  streams: z.coerce.number(),
  seconds: z.coerce.number(),
  taps: z.coerce.number(),
  points: z.coerce.number(),
  items: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      at: z.string(),
      seconds: z.coerce.number(),
      taps: z.coerce.number(),
      points: z.coerce.number(),
      host: hostSchema,
      coupons: z.array(z.string()),
      won: z.array(z.string()),
    }),
  ),
});
/** The broadcasts I watched, and what I did and won there. */
export async function getMyLiveActivity(phone: string) {
  return activitySchema.parse(await rpc('my_live_activity', { p_phone: phone }));
}
export async function planLive(phone: string, title: string, at: string): Promise<void> {
  await rpc('live_plan_create', { p_phone: phone, p_title: title, p_at: at });
}
export async function cancelLivePlan(phone: string, plan: string): Promise<void> {
  await rpc('live_plan_cancel', { p_phone: phone, p_plan: plan });
}
export async function remindLive(phone: string, plan: string, on: boolean): Promise<void> {
  await rpc('live_remind', { p_phone: phone, p_plan: plan, p_on: on });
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
  action: 'publish' | 'watch' | 'speak' | 'hear' | 'answer' | 'look' | 'close' | 'status',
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
const SPEAKERS_KEY = 'live_speakers';
export async function getAdminLive(): Promise<AdminLive & { speakers: number }> {
  const [live, rows] = await Promise.all([
    call(getSupabase().rpc('admin_live')),
    call(getSupabase().from('settings').select('key, value').in('key', [SPEAKERS_KEY])),
  ]);
  const n = Number(rows?.find((r) => r.key === SPEAKERS_KEY)?.value ?? 2);
  return { ...adminSchema.parse(live), speakers: Number.isFinite(n) ? n : 2 };
}
export async function setAdminLive(
  on: boolean,
  minutes: number,
  viewers: number,
  speakers: number,
): Promise<void> {
  await call(
    getSupabase()
      .from('settings')
      .upsert([{ key: SPEAKERS_KEY, value: speakers }], { onConflict: 'key' }),
  );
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
