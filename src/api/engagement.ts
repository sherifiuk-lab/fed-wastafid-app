import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';

// ---------------------------------------------------------------------------
// Daily streak
// ---------------------------------------------------------------------------

const checkinSchema = z.object({
  already: z.boolean(),
  streak: z.coerce.number(),
  awarded: z.coerce.number(),
  bonus: z.boolean().optional(),
});
export type Checkin = z.infer<typeof checkinSchema>;

/** First open of the (Cairo) day earns a point; every 7th day in a row adds a bonus. */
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
      views: z.coerce.number(),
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
});
export type AdvertiserProfile = z.infer<typeof profileSchema>;

export async function getAdvertiserProfile(id: string): Promise<AdvertiserProfile | null> {
  const data = await call(getSupabase().rpc('advertiser_profile', { p_id: id }));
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
  return z
    .object({ code: z.string(), points: z.coerce.number() })
    .parse(
      await call(getSupabase().rpc('redeem_coupon', { p_phone: phone, p_coupon_id: couponId })),
    );
}

const myCouponSchema = z.object({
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
    .parse(await call(getSupabase().rpc('my_coupons', { p_phone: phone })));
}

export interface CouponInput {
  title: string;
  description: string;
  points: number;
  quantity: number;
  expiresAt: string;
  /** Own ad to link it to (its button on the home page). */
  adId?: string | null;
}

export async function submitCoupon(
  phone: string,
  input: CouponInput,
): Promise<'pending' | 'published'> {
  const args = {
    p_phone: phone,
    p_title: input.title,
    p_description: input.description,
    p_points: input.points,
    p_quantity: input.quantity,
    p_expires_at: input.expiresAt,
  };
  // The linked version only when an ad is chosen (the old call keeps working everywhere).
  const raw = input.adId
    ? await call(getSupabase().rpc('advertiser_submit_coupon_v2', { ...args, p_ad_id: input.adId }))
    : await call(getSupabase().rpc('advertiser_submit_coupon', args));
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
});
export type CouponOffer = z.infer<typeof offerSchema>;

export async function getMyCouponOffers(phone: string): Promise<CouponOffer[]> {
  return z
    .array(offerSchema)
    .parse(await call(getSupabase().rpc('my_coupon_offers', { p_phone: phone })));
}

export async function confirmCouponCode(
  phone: string,
  code: string,
): Promise<{ title: string; member: string }> {
  return z
    .object({ title: z.string(), member: z.string() })
    .parse(await call(getSupabase().rpc('confirm_coupon_code', { p_phone: phone, p_code: code })));
}

export interface CouponBuyerRow {
  id: string;
  name: string;
  /** Full number for the admin, the last 4 digits for the advertiser. */
  phone: string;
  code: string;
  created_at: string;
  used_at: string | null;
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
      }),
    )
    .parse(
      await call(getSupabase().rpc('my_coupon_buyers', { p_phone: phone, p_coupon_id: couponId })),
    );
  return rows.map(({ phone_end, ...r }) => ({ ...r, phone: `•••${phone_end}` }));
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
