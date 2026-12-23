import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';
import { getDeviceId } from '@/lib/device';

// ---------------------------------------------------------------------------
// Daily streak
// ---------------------------------------------------------------------------

const checkinSchema = z.object({
  already: z.boolean(),
  streak: z.coerce.number(),
  awarded: z.coerce.number(),
  bonus: z.boolean().optional(),
  /** Yesterday was missed and the month's freeze kept the streak going. */
  frozen: z.boolean().optional(),
});
export type Checkin = z.infer<typeof checkinSchema>;

/** First open of the (Cairo) day earns a point; every 7th day in a row adds a bonus. This is the
 * member's one days-in-a-row streak (Home 🔥 and «ميلادي»); one missed day a month is forgiven. */
export async function dailyCheckin(phone: string): Promise<Checkin> {
  return checkinSchema.parse(await call(getSupabase().rpc('daily_checkin', { p_phone: phone })));
}

// ---------------------------------------------------------------------------
// Leaderboard
// ---------------------------------------------------------------------------

const leaderSchema = z.object({
  rank: z.coerce.number(),
  score: z.coerce.number(),
  name: z.string(),
  governorate: z.string(),
  avatar: z.string(),
  me: z.boolean(),
});
const boardSchema = z.object({
  month_start: z.string(),
  prize: z.string(),
  top: z.array(leaderSchema),
  me: z.object({ rank: z.coerce.number(), score: z.coerce.number() }).nullable(),
});
export type Leaderboard = z.infer<typeof boardSchema>;

export async function getLeaderboard(governorate: string): Promise<Leaderboard> {
  return boardSchema.parse(
    await call(getSupabase().rpc('leaderboard', { p_governorate: governorate })),
  );
}

// ---------------------------------------------------------------------------
// Advertiser pages and follows
// ---------------------------------------------------------------------------

const profileSchema = z.object({
  id: z.string(),
  name: z.string(),
  avatar: z.string(),
  governorate: z.string(),
  followers: z.coerce.number(),
  following: z.boolean(),
  ads: z.array(
    z.object({
      id: z.string(),
      url: z.string(),
      media_type: z.string(),
      title: z.string(),
      description: z.string(),
      link: z.string(),
      // Older databases (before the posters migration) don't send it.
      poster_url: z.string().default(''),
      views: z.coerce.number(),
      reward_id: z.string().nullish(),
      coupon_id: z.string().nullish(),
    }),
  ),
  rewards: z.array(z.object({ id: z.string(), title: z.string(), points: z.coerce.number() })),
  coupons: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      points_cost: z.coerce.number(),
      remaining: z.coerce.number(),
    }),
  ),
  /** Their external links (the first is the main one) and the contact number if shown. */
  links: z.array(z.string()).default([]),
  contact_whatsapp: z.string().default(''),
});
export type AdvertiserProfile = z.infer<typeof profileSchema>;

export async function getAdvertiserProfile(id: string): Promise<AdvertiserProfile | null> {
  const data = await call(getSupabase().rpc('advertiser_profile_v3', { p_id: id }));
  return data ? profileSchema.parse(data) : null;
}

export async function followAdvertiser(
  phone: string,
  id: string,
  follow: boolean,
): Promise<{ following: boolean; followers: number }> {
  return z
    .object({ following: z.boolean(), followers: z.coerce.number() })
    .parse(
      await call(
        getSupabase().rpc('follow_advertiser', { p_phone: phone, p_id: id, p_follow: follow }),
      ),
    );
}

// ---------------------------------------------------------------------------
// Coupons
// ---------------------------------------------------------------------------

const couponSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  points_cost: z.coerce.number(),
  quantity: z.coerce.number(),
  remaining: z.coerce.number(),
  expires_at: z.string().nullable(),
  governorate: z.string().default(''),
  created_at: z.string().default(''),
  mine: z.boolean(),
  advertiser: z
    .object({ id: z.string(), name: z.string(), avatar: z.string(), governorate: z.string() })
    .nullable(),
});
export type Coupon = z.infer<typeof couponSchema>;

export async function getCoupons(): Promise<Coupon[]> {
  return z.array(couponSchema).parse(await call(getSupabase().rpc('coupons_feed')));
}

export async function redeemCoupon(
  phone: string,
  couponId: string,
): Promise<{ code: string; points: number }> {
  // One device, one purchase per coupon round (the server refuses a second one).
  const res = await call(
    getSupabase().rpc('redeem_coupon_v2', {
      p_phone: phone,
      p_coupon_id: couponId,
      p_device: getDeviceId(),
    }),
  );
  return z.object({ code: z.string(), points: z.coerce.number() }).parse(res);
}

const myCouponSchema = z.object({
  id: z.string().default(''),
  rating: z.coerce.number().nullable().default(null),
  code: z.string(),
  created_at: z.string(),
  used_at: z.string().nullable(),
  points: z.coerce.number(),
  title: z.string(),
  description: z.string(),
  expires_at: z.string().nullable(),
  advertiser: z.string(),
});
export type MyCoupon = z.infer<typeof myCouponSchema>;

export async function getMyCoupons(phone: string): Promise<MyCoupon[]> {
  return z
    .array(myCouponSchema)
    .parse(await call(getSupabase().rpc('my_coupons_v2', { p_phone: phone })));
}

/** «تمام» (true) or «مش تمام» (false) after the coupon was handed over; once per coupon. */
export async function rateCoupon(
  phone: string,
  redemptionId: string,
  good: boolean,
): Promise<void> {
  await call(
    getSupabase().rpc('rate_coupon', {
      p_phone: phone,
      p_redemption_id: redemptionId,
      p_good: good,
    }),
  );
}

export interface CouponInput {
  title: string;
  description: string;
  points: number;
  quantity: number;
  expiresAt: string;
  /** Own ad to link it to (its button on the home page). */
  adId?: string | null;
  /** Only members of this governorate can buy it; '' = all of Egypt. */
  governorate?: string;
}

export async function submitCoupon(
  phone: string,
  input: CouponInput,
): Promise<'pending' | 'published'> {
  // No ad and '' (all of Egypt) behave exactly like the older versions did.
  const raw = await call(
    getSupabase().rpc('advertiser_submit_coupon_v3', {
      p_phone: phone,
      p_title: input.title,
      p_description: input.description,
      p_points: input.points,
      p_quantity: input.quantity,
      p_expires_at: input.expiresAt,
      p_ad_id: input.adId ?? null,
      p_governorate: input.governorate ?? '',
    } as never),
  );
  return z.object({ status: z.enum(['pending', 'published']) }).parse(raw).status;
}

/** Change my coupon; new words wait for the admin, numbers and dates apply at once. */
export async function editCoupon(
  phone: string,
  id: string,
  input: CouponInput,
): Promise<'pending' | 'published'> {
  const raw = await call(
    getSupabase().rpc('advertiser_edit_coupon', {
      p_phone: phone,
      p_id: id,
      p_title: input.title,
      p_description: input.description,
      p_points: input.points,
      p_quantity: input.quantity,
      p_expires_at: input.expiresAt,
      p_ad_id: input.adId ?? null,
      p_governorate: input.governorate ?? '',
    } as never),
  );
  return z.object({ status: z.enum(['pending', 'published']) }).parse(raw).status;
}

const offerSchema = z.object({
  id: z.string(),
  title: z.string(),
  points_cost: z.coerce.number(),
  quantity: z.coerce.number(),
  remaining: z.coerce.number(),
  status: z.enum(['pending', 'published', 'rejected']),
  review_note: z.string(),
  expires_at: z.string().nullable(),
  redeemed: z.coerce.number(),
  used: z.coerce.number(),
  description: z.string().default(''),
  ad_id: z.string().nullish(),
  governorate: z.string().default(''),
  /** Bought and not received yet: its words are kept for those buyers. */
  locked: z.boolean().default(false),
});
export type CouponOffer = z.infer<typeof offerSchema>;

export async function getMyCouponOffers(phone: string): Promise<CouponOffer[]> {
  return z
    .array(offerSchema)
    .parse(await call(getSupabase().rpc('my_coupon_offers_v2', { p_phone: phone })));
}

const scannedSchema = z.object({
  title: z.string(),
  member: z.string().default(''),
  /** Full name and number of the buyer (older servers sent only the first name). */
  name: z.string().optional(),
  phone: z.string().optional(),
  code: z.string().optional(),
});
export type ConfirmedCoupon = z.infer<typeof scannedSchema>;

/** Hand over the coupon whose code the buyer shows (typed or scanned). */
export async function confirmCouponCode(phone: string, code: string): Promise<ConfirmedCoupon> {
  return scannedSchema.parse(
    await call(getSupabase().rpc('confirm_coupon_code', { p_phone: phone, p_code: code })),
  );
}

const peekSchema = z.object({
  code: z.string(),
  title: z.string(),
  name: z.string(),
  phone: z.string(),
  used_at: z.string().nullable(),
  delivered_by_name: z.string().nullable().default(null),
});
export type CouponPeek = z.infer<typeof peekSchema>;

/** Who bought this code (and whether it was handed over), without handing it over. */
export async function peekCouponCode(phone: string, code: string): Promise<CouponPeek> {
  return peekSchema.parse(
    await call(getSupabase().rpc('peek_coupon_code', { p_phone: phone, p_code: code })),
  );
}

export interface CouponBuyerRow {
  id: string;
  name: string;
  /** Full number for the admin, the last 4 digits for the advertiser. */
  phone: string;
  code: string;
  created_at: string;
  used_at: string | null;
  /** 1 = تمام, -1 = مش تمام, null = not rated. */
  rating?: number | null;
  /** Who pressed «تم التسليم» or scanned it (null for coupons handed over before this was kept). */
  delivered_by_name?: string | null;
}

/** Who bought one of the advertiser's coupons (newest first). */
export async function getMyCouponBuyers(
  phone: string,
  couponId: string,
): Promise<CouponBuyerRow[]> {
  const rows = z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        phone_end: z.string(),
        code: z.string(),
        created_at: z.string(),
        used_at: z.string().nullable(),
        rating: z.coerce.number().nullable().default(null),
        delivered_by_name: z.string().nullable().default(null),
      }),
    )
    .parse(
      await call(getSupabase().rpc('my_coupon_buyers', { p_phone: phone, p_coupon_id: couponId })),
    );
  return rows.map(({ phone_end, ...r }) => ({ ...r, phone: `•••${phone_end}` }));
}

const reportSchema = z.array(
  z.object({
    id: z.string(),
    title: z.string(),
    round: z.coerce.number(),
    bought: z.coerce.number(),
    delivered: z.coerce.number(),
    avg_minutes: z.coerce.number().nullable(),
    good: z.coerce.number(),
    bad: z.coerce.number(),
  }),
);
export type CouponReportRow = z.infer<typeof reportSchema>[number];

/** The advertiser's numbers per coupon: bought, delivered, delivery time, ratings. */
export async function getMyCouponReport(phone: string): Promise<CouponReportRow[]> {
  return reportSchema.parse(await call(getSupabase().rpc('my_coupon_report', { p_phone: phone })));
}

/** The advertiser hands over a bought coupon («تم التسليم»). */
export async function deliverCoupon(phone: string, redemptionId: string): Promise<void> {
  await call(
    getSupabase().rpc('deliver_coupon', { p_phone: phone, p_redemption_id: redemptionId }),
  );
}

// ---------------------------------------------------------------------------
// Prize owners and winners
// ---------------------------------------------------------------------------

const resultSchema = z.object({
  reward_id: z.string(),
  title: z.string(),
  points: z.coerce.number(),
  round_status: z.string().nullable(),
  joined: z.coerce.number(),
  min: z.coerce.number().nullable(),
  draw_at: z.string().nullable(),
  last_drawn_at: z.string().nullable(),
  winners: z.array(
    z.object({
      rank: z.coerce.number(),
      name: z.string(),
      phone: z.string(),
      claimed: z.boolean(),
    }),
  ),
});
export type RewardResult = z.infer<typeof resultSchema>;

/** The reward owner's draws: current round and the latest winners (name and phone). */
export async function getMyRewardResults(phone: string): Promise<RewardResult[]> {
  return z
    .array(resultSchema)
    .parse(await call(getSupabase().rpc('my_reward_results', { p_phone: phone })));
}

const contactSchema = z.object({
  kind: z.enum(['owner', 'admin']),
  name: z.string(),
  phone: z.string(),
  email: z.string(),
});
export type PrizeContact = z.infer<typeof contactSchema>;

/** For the winner: how to reach whoever gives the prize. */
export async function getPrizeContact(roundId: string): Promise<PrizeContact> {
  return contactSchema.parse(
    await call(getSupabase().rpc('prize_contact', { p_round_id: roundId })),
  );
}

const shareSchema = z.object({ awarded: z.coerce.number(), already: z.boolean().default(false) });

/** Records a share of a coupon or a prize; the points come once per item, however often. */
export async function shareItem(
  phone: string,
  kind: 'coupon' | 'reward',
  id: string,
): Promise<{ awarded: number; already: boolean }> {
  return shareSchema.parse(
    await call(getSupabase().rpc('share_item', { p_phone: phone, p_kind: kind, p_id: id })),
  );
}
