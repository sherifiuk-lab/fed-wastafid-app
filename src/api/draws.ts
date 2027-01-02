import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';
import { getDeviceId } from '@/lib/device';

const itemSchema = z.object({
  reward_id: z.string(),
  title: z.string(),
  desc: z.string().nullish(),
  points: z.coerce.number(),
  sponsor: z.string().nullish(),
  winners_count: z.coerce.number(),
  min: z.coerce.number(),
  deduct: z.boolean(),
  round_id: z.string(),
  status: z.enum(['open', 'counting', 'drawn', 'cancelled']),
  draw_at: z.string().nullish(),
  drawn_at: z.string().nullish(),
  results_until: z.string().nullish(),
  joined: z.coerce.number(),
  me_joined: z.boolean(),
  /** Joined only from inside a broadcast (missing on a database before 20270311000000). */
  live_only: z.boolean().default(false),
  /** Paid as money to the winner (missing on a database before 20270315000000). */
  cash: z.boolean().default(false),
  live_id: z.string().nullish(),
  /** False once the number is reached (missing on a database before 20270312000000). */
  takes: z.boolean().default(true),
  /** Countdown length once full, in minutes (59 on databases before the setting existed). */
  countdown: z.coerce.number().default(59),
  wheel: z.array(z.object({ n: z.string(), k: z.string() })),
  winners: z.array(
    z.object({
      rank: z.coerce.number(),
      name: z.string(),
      phone_hint: z.string(),
      k: z.string(),
      me: z.boolean(),
    }),
  ),
});

export type DrawStatus = z.infer<typeof itemSchema>['status'];

export interface DrawItem {
  rewardId: string;
  title: string;
  description: string;
  points: number;
  sponsor: string;
  winnersCount: number;
  min: number;
  deduct: boolean;
  roundId: string;
  status: DrawStatus;
  drawAt: string | null;
  drawnAt: string | null;
  resultsUntil: string | null;
  joined: number;
  meJoined: boolean;
  /** Joined only from inside a live broadcast that shows it. */
  liveOnly: boolean;
  /** Paid as money, to a number in the winner's name. */
  cash: boolean;
  /** The broadcast showing it now, for a live-only prize. */
  liveId: string | null;
  /** False once the number is reached: no one else gets in. */
  takes: boolean;
  /** Minutes the countdown runs once the draw is full (admin setting, up to 23:59). */
  countdownMinutes: number;
  /** Up to 200 entrants (first two words of the name) and a stable key per entrant. */
  wheel: { name: string; key: string }[];
  winners: { rank: number; name: string; phoneHint: string; key: string; me: boolean }[];
}

export function toItem(raw: unknown): DrawItem {
  const i = itemSchema.parse(raw);
  return {
    rewardId: i.reward_id,
    title: i.title,
    description: i.desc ?? '',
    points: i.points,
    sponsor: i.sponsor ?? '',
    winnersCount: i.winners_count,
    min: i.min,
    deduct: i.deduct,
    countdownMinutes: i.countdown,
    roundId: i.round_id,
    status: i.status,
    drawAt: i.draw_at ?? null,
    drawnAt: i.drawn_at ?? null,
    resultsUntil: i.results_until ?? null,
    joined: i.joined,
    meJoined: i.me_joined,
    liveOnly: i.live_only,
    cash: i.cash,
    liveId: i.live_id ?? null,
    takes: i.takes,
    wheel: i.wheel.map((w) => ({ name: w.n, key: w.k })),
    winners: i.winners.map((w) => ({
      rank: w.rank,
      name: w.name,
      phoneHint: w.phone_hint,
      key: w.k,
      me: w.me,
    })),
  };
}

export interface DrawsOverview {
  /** Server clock minus device clock, for countdowns in server time. */
  clockOffset: number;
  items: DrawItem[];
  points: number | null;
}

const overviewSchema = z.object({
  now: z.string(),
  items: z.array(z.unknown()),
  points: z.coerce.number().nullish(),
});

/** Every reward with its current round; also runs any draw whose time has come. */
export async function getDrawsOverview(): Promise<DrawsOverview> {
  const raw = overviewSchema.parse(await call(getSupabase().rpc('draws_overview')));
  return {
    clockOffset: Date.parse(raw.now) - Date.now(),
    items: raw.items.map(toItem),
    points: raw.points ?? null,
  };
}

export async function joinDraw(
  phone: string,
  rewardId: string,
): Promise<{ points: number; item: DrawItem }> {
  // One device, one entry per prize (the server refuses a second one with a readable message).
  const res = await call(
    getSupabase().rpc('draw_join_v2', {
      p_phone: phone,
      p_reward_id: rewardId,
      p_device: getDeviceId(),
    }),
  );
  const raw = z.object({ points: z.coerce.number(), item: z.unknown() }).parse(res);
  return { points: raw.points, item: toItem(raw.item) };
}

const prizeSchema = z.object({
  title: z.string(),
  sponsor: z.string().nullish(),
  rank: z.coerce.number(),
  name: z.string(),
  phone: z.string(),
  code: z.string().nullish(),
  link: z.string().nullish(),
  drawn_at: z.string().nullish(),
  round_id: z.string(),
});

export interface Prize {
  title: string;
  sponsor: string;
  rank: number;
  name: string;
  code: string;
  link: string;
  drawnAt: string | null;
}

/** Winner only: the server refuses everyone else. */
export async function getMyPrize(roundId: string): Promise<Prize> {
  const p = prizeSchema.parse(await call(getSupabase().rpc('my_prize', { p_round_id: roundId })));
  return {
    title: p.title,
    sponsor: p.sponsor ?? '',
    rank: p.rank,
    name: p.name,
    code: p.code ?? '',
    link: p.link ?? '',
    drawnAt: p.drawn_at ?? null,
  };
}

const myDrawSchema = z.array(
  z.object({
    round_id: z.string(),
    title: z.string(),
    status: z.enum(['open', 'counting', 'drawn', 'cancelled']),
    joined_at: z.string(),
    drawn_at: z.string().nullish(),
    points_paid: z.coerce.number(),
    won: z.boolean(),
  }),
);
export type MyDraw = z.infer<typeof myDrawSchema>[number];

export async function getMyDraws(phone: string): Promise<MyDraw[]> {
  return myDrawSchema.parse((await call(getSupabase().rpc('my_draws', { p_phone: phone }))) ?? []);
}

const participantsSchema = z.object({
  total: z.coerce.number(),
  items: z.array(
    z.object({
      name: z.string(),
      avatar: z.string().default(''),
      joined_at: z.string(),
      me: z.boolean().default(false),
      birthday: z.boolean().default(false),
    }),
  ),
});
export type Participants = z.infer<typeof participantsSchema>;

export const PARTICIPANTS_PAGE = 40;

/** Everyone in a draw round, in joining order (registered members only; names and photos). */
export async function getDrawParticipants(
  phone: string,
  roundId: string,
  offset: number,
): Promise<Participants> {
  return participantsSchema.parse(
    await call(
      getSupabase().rpc('draw_participants', {
        p_phone: phone,
        p_round_id: roundId,
        p_offset: offset,
        p_limit: PARTICIPANTS_PAGE,
      }),
    ),
  );
}
