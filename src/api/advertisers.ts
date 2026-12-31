import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';
import { ApiError, isMissingRpc } from './errors';
import { mediaUploadUrl, putMediaFile } from './media';

// ---------------------------------------------------------------------------
// Roles
// ---------------------------------------------------------------------------

const rolesSchema = z.object({
  advertiser: z.boolean(),
  rewards: z.boolean(),
  needs_approval: z.boolean(),
  min_reward_points: z.coerce.number().default(5),
  // Older databases don't send these: coupons follow the advertiser permission there.
  coupons: z.boolean().optional(),
  category_id: z.string().nullish(),
  delegate: z.boolean().optional(),
});

export interface MemberRoles {
  advertiser: boolean;
  rewards: boolean;
  /** Whether the admin reviews member ads/rewards before they go live. */
  needsApproval: boolean;
  /** Lowest entry cost for a member's reward (admin setting). */
  minRewardPoints: number;
  /** May offer coupons (the admin can take it away from an advertiser). */
  coupons: boolean;
  /** The category chosen when they asked to become an advertiser (preselected on new ads). */
  categoryId: string | null;
  /** Somebody (the admin or an advertiser) let them confirm coupon delivery. */
  delegate: boolean;
}

export async function getMyRoles(phone: string): Promise<MemberRoles> {
  const r = rolesSchema.parse(await call(getSupabase().rpc('my_roles', { p_phone: phone })));
  return {
    advertiser: r.advertiser,
    rewards: r.rewards,
    needsApproval: r.needs_approval,
    minRewardPoints: r.min_reward_points,
    coupons: r.coupons ?? r.advertiser,
    categoryId: r.category_id ?? null,
    delegate: r.delegate ?? false,
  };
}

// ---------------------------------------------------------------------------
// Categories and «أعلن معانا» requests
// ---------------------------------------------------------------------------

export interface CategoryOption {
  id: string;
  name: string;
  color: string;
}

/** Live categories, in the admin's order (the six fixed ones first). */
export async function getAdCategories(): Promise<CategoryOption[]> {
  return (
    (await call(
      getSupabase()
        .from('ad_categories')
        .select('id, name, color')
        .eq('status', 'active')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
    )) ?? []
  );
}

/** A category: one from the list, or a new name (the admin approves it). */
export interface CategoryChoice {
  id: string | null;
  newName: string;
}

export async function requestAdvertiser(
  phone: string,
  input: { name: string; contactPhone: string; category: CategoryChoice },
): Promise<void> {
  await call(
    getSupabase().rpc('request_advertiser', {
      p_phone: phone,
      p_name: input.name,
      p_contact_phone: input.contactPhone,
      p_category_id: input.category.id as unknown as string,
      p_new_category: input.category.newName,
    }),
  );
}

const requestSchema = z
  .object({
    id: z.string(),
    status: z.enum(['pending', 'approved', 'rejected']),
    review_note: z.string(),
    created_at: z.string(),
  })
  .nullable();
export type MyAdvertiserRequest = z.infer<typeof requestSchema>;

export async function getMyAdvertiserRequest(phone: string): Promise<MyAdvertiserRequest> {
  return requestSchema.parse(
    await call(getSupabase().rpc('my_advertiser_request', { p_phone: phone })),
  );
}

// ---------------------------------------------------------------------------
// Advertiser ads
// ---------------------------------------------------------------------------

/**
 * Uploads a file for the advertiser: the database hands out a one-time path (ticket), and
 * only that exact path is let in (by the R2 upload endpoint, or the Supabase Storage policy
 * when no endpoint is set). No admin account or secret key involved.
 */
export async function uploadMemberAdFile(
  phone: string,
  file: Blob,
  extension: string,
): Promise<string> {
  const supabase = getSupabase();
  const path = await call(supabase.rpc('request_ad_upload', { p_phone: phone, p_ext: extension }));
  if (!path) throw new ApiError('upload-ticket-missing');
  if (mediaUploadUrl()) return putMediaFile(path, file);
  const { error } = await supabase.storage.from('ads').upload(path, file, {
    contentType: file.type || undefined,
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) throw new ApiError(error.message);
  return supabase.storage.from('ads').getPublicUrl(path).data.publicUrl;
}

export interface MemberAdInput {
  url: string;
  mediaType: '' | 'image' | 'video';
  /** Still picture shown before the video starts ('' = none). */
  posterUrl: string;
  title: string;
  description: string;
  link: string;
  /** Required for advertisers (ISO time). */
  expiresAt: string;
  category: CategoryChoice;
  /** '' = all of Egypt. */
  governorate: string;
}

export type ReviewStatus = 'pending' | 'published' | 'rejected';

export async function saveMyAd(
  phone: string,
  id: string | null,
  input: MemberAdInput,
): Promise<{ id: string; status: ReviewStatus }> {
  const args = {
    p_phone: phone,
    // Supabase types the optional uuid as string; null means "new ad".
    p_id: id as unknown as string,
    p_url: input.url,
    p_media_type: input.mediaType,
    p_title: input.title,
    p_description: input.description,
    p_link: input.link,
    p_expires_at: input.expiresAt,
    p_category_id: input.category.id as unknown as string,
    p_new_category: input.category.newName,
    p_governorate: input.governorate,
  };
  let raw: unknown;
  try {
    raw = await call(
      getSupabase().rpc('advertiser_save_ad_v3', { ...args, p_poster_url: input.posterUrl }),
    );
  } catch (e) {
    // Database without the posters migration yet: save the ad without its poster.
    if (!isMissingRpc(e)) throw e;
    raw = await call(getSupabase().rpc('advertiser_save_ad_v2', args));
  }
  return z
    .object({ id: z.string(), status: z.enum(['pending', 'published', 'rejected']) })
    .parse(raw);
}

export async function deleteMyAd(phone: string, id: string): Promise<void> {
  await call(getSupabase().rpc('advertiser_delete_ad', { p_phone: phone, p_id: id }));
}

const myAdSchema = z.object({
  id: z.string(),
  url: z.string(),
  link: z.string(),
  media_type: z.string(),
  // Older databases (before the posters migration) don't send it.
  poster_url: z.string().default(''),
  title: z.string(),
  description: z.string(),
  expires_at: z.string().nullable(),
  status: z.enum(['pending', 'published', 'rejected']),
  review_note: z.string(),
  created_at: z.string(),
  category_id: z.string().nullish(),
  governorate: z.string().default(''),
  views: z.coerce.number(),
  opens: z.coerce.number(),
  reward_id: z.string().nullish(),
  coupon_id: z.string().nullish(),
});
export type MyAd = z.infer<typeof myAdSchema>;

/** How many members follow me (a number, never names). 0 on an older database. */
export async function getMyFollowerCount(phone: string): Promise<number> {
  try {
    const data = await call(getSupabase().rpc('my_follower_count', { p_phone: phone }));
    return z.coerce.number().parse(data);
  } catch {
    return 0;
  }
}

const adFollowersSchema = z.object({
  total: z.coerce.number(),
  new_week: z.coerce.number(),
  by_governorate: z.array(z.object({ name: z.string(), count: z.coerce.number() })),
  followers: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      avatar: z.string().default(''),
      governorate: z.string().default(''),
      since: z.string(),
    }),
  ),
});
export type AdFollowers = z.infer<typeof adFollowersSchema>;
export type AdFollower = AdFollowers['followers'][number];

/** Who follows my ads: totals, a count per governorate, and the members (name and governorate). */
export async function getMyAdFollowers(phone: string): Promise<AdFollowers> {
  return adFollowersSchema.parse(
    await call(getSupabase().rpc('my_ad_followers', { p_phone: phone })),
  );
}

export async function getMyAds(phone: string): Promise<MyAd[]> {
  return z.array(myAdSchema).parse(await call(getSupabase().rpc('my_ads_v3', { p_phone: phone })));
}

// ---------------------------------------------------------------------------
// Member rewards
// ---------------------------------------------------------------------------

export interface MemberRewardInput {
  title: string;
  description: string;
  points: number;
  min: number;
  winners: number;
  countdownMinutes: number;
  codes: string;
  link: string;
  /** Optional e-mail the winner can write to. */
  email: string;
  /** Own ad to link it to (its button on the home page). */
  adId?: string | null;
  /** Joined only from inside a live broadcast. */
  liveOnly: boolean;
}

export async function submitMyReward(
  phone: string,
  input: MemberRewardInput,
): Promise<'pending' | 'approved'> {
  const args = {
    p_phone: phone,
    p_title: input.title,
    p_description: input.description,
    p_points: input.points,
    p_min: input.min,
    p_winners: input.winners,
    p_countdown: input.countdownMinutes,
    // Always deducted for members' rewards (the database enforces it too).
    p_deduct: true,
    p_codes: input.codes,
    p_link: input.link,
    p_email: input.email,
  };
  // No ad (null) behaves exactly like the older version did; the generated types don't know
  // the argument may be null, hence the cast.
  const raw = await call(
    getSupabase().rpc('member_submit_reward_v3', {
      ...args,
      p_ad_id: input.adId ?? null,
      p_live_only: input.liveOnly,
    } as never),
  );
  return z.object({ status: z.enum(['pending', 'approved']) }).parse(raw).status;
}

/** Change my prize (waiting, refused or live). A live one keeps running until the admin approves. */
export async function editMyReward(
  phone: string,
  id: string,
  input: MemberRewardInput,
): Promise<'pending' | 'approved'> {
  const raw = await call(
    getSupabase().rpc('member_edit_reward_v2', {
      p_phone: phone,
      p_id: id,
      p_title: input.title,
      p_description: input.description,
      p_points: input.points,
      p_min: input.min,
      p_winners: input.winners,
      p_countdown: input.countdownMinutes,
      p_codes: input.codes,
      p_link: input.link,
      p_email: input.email,
      p_ad_id: input.adId ?? null,
      p_live_only: input.liveOnly,
    } as never),
  );
  return z.object({ status: z.enum(['pending', 'approved']) }).parse(raw).status;
}

const myRewardSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  points: z.coerce.number(),
  min: z.coerce.number(),
  winners: z.coerce.number(),
  /** Minutes. */
  countdown: z.coerce.number(),
  codes: z.string(),
  link: z.string(),
  email: z.string(),
  ad_id: z.string().nullable(),
  /** Set once it is live; a waiting row with it is an edit. */
  reward_id: z.string().nullable(),
  live_only: z.boolean().default(false),
  /** Members joined its draw: name, details and price are kept for them. */
  locked: z.boolean(),
  status: z.enum(['pending', 'approved', 'rejected']),
  review_note: z.string(),
  created_at: z.string(),
});
export type MyRewardRequest = z.infer<typeof myRewardSchema>;

export async function getMyRewardRequests(phone: string): Promise<MyRewardRequest[]> {
  return z
    .array(myRewardSchema)
    .parse(await call(getSupabase().rpc('my_reward_requests_v2', { p_phone: phone })));
}

// ---------------------------------------------------------------------------
// Visits and views (public)
// ---------------------------------------------------------------------------

/** One more app open (refreshes included). Never blocks the app. */
export async function recordVisit(): Promise<void> {
  await call(getSupabase().rpc('record_visit'));
}

/** One more view: the ad stayed on screen for 2 s. */
export async function recordAdView(adId: string): Promise<void> {
  await call(getSupabase().rpc('record_ad_view', { p_ad_id: adId }));
}

/** Views per ad id (public table, kept live through Realtime). */
export async function getAdViews(): Promise<Record<string, number>> {
  const rows = (await call(getSupabase().from('ad_stats').select('ad_id, views'))) ?? [];
  return Object.fromEntries(rows.map((r) => [r.ad_id, r.views]));
}
