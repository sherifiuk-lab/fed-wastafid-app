import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';

/** Every way of earning points that the admin can turn on or off («مصادر النقاط»). */
export const POINT_SOURCES = [
  'contacts',
  'share',
  'link_open',
  'referral',
  'checkin',
  'presence',
  'birthday',
  'birthday_gift',
  'post',
  'comment',
  'post_share',
] as const;
export type PointSource = (typeof POINT_SOURCES)[number];

/** The setting that holds each source's points. */
export const AMOUNT_KEY: Record<PointSource, string> = {
  contacts: 'points_per_contact',
  share: 'points_per_share',
  link_open: 'points_per_open',
  referral: 'points_per_signup',
  checkin: 'points_per_checkin',
  presence: 'presence_points',
  birthday: 'birthday_points',
  birthday_gift: 'birthday_gift_points',
  post: 'points_per_post',
  comment: 'points_per_comment',
  post_share: 'points_per_post_share',
};

const sourceSchema = z.object({
  key: z.enum(POINT_SOURCES),
  on: z.boolean(),
  points: z.coerce.number(),
});
export type PointSourceState = z.infer<typeof sourceSchema>;

/** Which sources pay now (older servers: none listed, so the app treats every source as on). */
export async function getPointsSources(): Promise<PointSourceState[]> {
  const raw = await call(getSupabase().rpc('points_sources'));
  return z
    .array(z.unknown())
    .parse(raw ?? [])
    .flatMap((x) => {
      const r = sourceSchema.safeParse(x);
      return r.success ? [r.data] : [];
    });
}

const awardSchema = z.object({
  awarded: z.coerce.number(),
  on: z.boolean(),
  /** Paid by the call that just happened (not by an earlier comment on the same post). */
  fresh: z.boolean().default(true),
  /** Published, but past a daily limit, so it paid nothing. */
  capped: z.boolean().default(false),
});
export type KhawaterAward = z.infer<typeof awardSchema>;

/** Where a post was shared. Only the Android app can tell; a browser never does ('unknown'). */
export type ShareApp =
  'whatsapp' | 'facebook' | 'messenger' | 'instagram' | 'telegram' | 'other' | 'unknown';

const shareAwardSchema = awardSchema.extend({
  /** How many members shared the post, me included. */
  shares: z.coerce.number().optional(),
});

/** Counts my share of a public post, and pays its points (each once per post). */
export async function sharePostAward(
  phone: string,
  post: string,
  app: ShareApp,
): Promise<z.infer<typeof shareAwardSchema>> {
  return shareAwardSchema.parse(
    await call(
      getSupabase().rpc('post_share_award_v2', { p_phone: phone, p_post: post, p_app: app }),
    ),
  );
}

/** What writing a post, or commenting on one, just paid me. */
export async function myKhawaterAward(
  phone: string,
  kind: 'post' | 'comment',
  post: string,
): Promise<KhawaterAward> {
  return awardSchema.parse(
    await call(
      getSupabase().rpc('my_khawater_award', { p_phone: phone, p_kind: kind, p_post: post }),
    ),
  );
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

export const KHAWATER_CAP_KEY = 'khawater_daily_points_cap';
/** How many posts pay a member in one day; 0 = no limit. */
export const POSTS_CAP_KEY = 'khawater_daily_posts_cap';

export interface AdminPointSources {
  sources: PointSourceState[];
  khawaterCap: number;
  postsCap: number;
}

export async function getAdminPointSources(): Promise<AdminPointSources> {
  const [sources, rows] = await Promise.all([
    getPointsSources(),
    call(
      getSupabase()
        .from('settings')
        .select('key, value')
        .in('key', [KHAWATER_CAP_KEY, POSTS_CAP_KEY]),
    ),
  ]);
  const read = (key: string, fallback: number) => {
    const n = Number(rows?.find((r) => r.key === key)?.value ?? fallback);
    return Number.isFinite(n) ? n : fallback;
  };
  return { sources, khawaterCap: read(KHAWATER_CAP_KEY, 30), postsCap: read(POSTS_CAP_KEY, 0) };
}

export async function saveAdminPointSources(v: AdminPointSources): Promise<void> {
  const rows = [
    ...v.sources.flatMap((s) => [
      { key: `points_on_${s.key}`, value: s.on ? 1 : 0 },
      { key: AMOUNT_KEY[s.key], value: s.points },
    ]),
    { key: KHAWATER_CAP_KEY, value: v.khawaterCap },
    { key: POSTS_CAP_KEY, value: v.postsCap },
  ];
  await call(getSupabase().from('settings').upsert(rows, { onConflict: 'key' }));
}
