import { z } from 'zod';
import type { Database } from '@/types/database';
import { call } from './call';
import { getSupabase } from './client';
import { ApiError, isMissingRpc, toApiError } from './errors';
import { mediaUploadUrl, putMediaFile } from './media';

type Tables = Database['public']['Tables'];
export type AdRow = Tables['ads']['Row'];
export type RewardRow = Tables['rewards']['Row'];
export type MemberRow = Pick<
  Tables['members']['Row'],
  'id' | 'name' | 'phone' | 'invited_by' | 'is_new' | 'created_at' | 'registered_at' | 'points'
>;
export type NotificationRow = Tables['admin_notifications']['Row'];

// ---------------------------------------------------------------------------
// Admin session (Supabase Auth + admins table, checked by is_admin()).
// ---------------------------------------------------------------------------

export async function isAdmin(): Promise<boolean> {
  return (await call(getSupabase().rpc('is_admin'))) === true;
}

/**
 * What the admin must do after the password: nothing (already two-step), type the code from
 * their authenticator app, or first add the app by scanning a QR code (first time only).
 */
export type AdminMfaStep =
  | { kind: 'done' }
  | { kind: 'verify'; factorId: string }
  | { kind: 'enroll'; factorId: string; qr: string; secret: string };

/** Step 1 of the admin sign-in: email and password. The second step is always required. */
export async function adminSignIn(email: string, password: string): Promise<AdminMfaStep> {
  const { error } = await getSupabase().auth.signInWithPassword({ email, password });
  if (error) throw new ApiError(error.message);
  try {
    return await adminMfaStep();
  } catch (e) {
    await getSupabase().auth.signOut();
    throw e;
  }
}

/** Decides the second step for the signed-in account (see AdminMfaStep). */
export async function adminMfaStep(): Promise<AdminMfaStep> {
  const mfa = getSupabase().auth.mfa;
  const aal = await mfa.getAuthenticatorAssuranceLevel();
  if (aal.error) throw toApiError(aal.error);
  if (aal.data.currentLevel === 'aal2') return { kind: 'done' };

  const factors = await mfa.listFactors();
  if (factors.error) throw toApiError(factors.error);
  const verified = factors.data.totp[0];
  if (verified) return { kind: 'verify', factorId: verified.id };

  // A QR code shown before but never confirmed: drop it, so a fresh one can be made.
  for (const old of factors.data.all) {
    if (old.factor_type === 'totp' && old.status === 'unverified') {
      await mfa.unenroll({ factorId: old.id });
    }
  }
  const enrolled = await mfa.enroll({ factorType: 'totp', friendlyName: 'rontab-admin' });
  if (enrolled.error) throw toApiError(enrolled.error);
  return {
    kind: 'enroll',
    factorId: enrolled.data.id,
    qr: enrolled.data.totp.qr_code,
    secret: enrolled.data.totp.secret,
  };
}

/** Step 2: the 6-digit code from the authenticator app. Then the admins table is checked. */
export async function adminVerifyCode(factorId: string, code: string): Promise<void> {
  const { error } = await getSupabase().auth.mfa.challengeAndVerify({ factorId, code });
  if (error) throw new ApiError('bad-code');
  if (!(await isAdmin())) {
    await getSupabase().auth.signOut();
    throw new ApiError('not-admin');
  }
}

export async function adminSignOut(): Promise<void> {
  await getSupabase().auth.signOut();
}

/** The admin's email when the stored session passed both steps and is an admin, else null. */
export async function currentAdminEmail(): Promise<string | null> {
  const { data } = await getSupabase().auth.getSession();
  if (!data.session) return null;
  try {
    const aal = await getSupabase().auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal.data?.currentLevel !== 'aal2') return null;
    return (await isAdmin()) ? (data.session.user.email ?? '') : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

const shareStatsSchema = z.object({
  opens_total: z.coerce.number(),
  opens_today: z.coerce.number(),
  signups_total: z.coerce.number(),
  contacts_total: z.coerce.number(),
  points_given: z.coerce.number(),
  per_ad: z.record(z.string(), z.object({ opens: z.coerce.number(), sharers: z.coerce.number() })),
  top_sharers: z.array(
    z.object({
      name: z.string().nullable(),
      phone: z.string(),
      opens: z.coerce.number(),
      points: z.coerce.number(),
    }),
  ),
});
export type AdminShareStats = z.infer<typeof shareStatsSchema>;

export async function getShareStatsAdmin(): Promise<AdminShareStats> {
  return shareStatsSchema.parse(await call(getSupabase().rpc('admin_share_stats')));
}

const birthdayAdminSchema = z.object({
  enabled: z.boolean().default(true),
  members: z.coerce.number(),
  registered: z.coerce.number(),
  with_year: z.coerce.number(),
  counted_today: z.coerce.number(),
  active_7d: z.coerce.number(),
  active_30d: z.coerce.number(),
  sharing: z.coerce.number(),
  reminders: z.coerce.number(),
  gifts_this_year: z.coerce.number(),
  by_month: z.array(z.coerce.number()),
  badges_on: z.coerce.number().default(0),
  challenge_this_month: z.coerce.number().default(0),
  wishes: z.array(z.string()).default([]),
  top_governorates: z.array(z.object({ governorate: z.string(), count: z.coerce.number() })),
});
export type AdminBirthdayStats = z.infer<typeof birthdayAdminSchema>;

/** «ميلادي» numbers: who registered, who keeps the daily presence, where they are. */
export async function getBirthdayAdminStats(): Promise<AdminBirthdayStats> {
  return birthdayAdminSchema.parse(await call(getSupabase().rpc('admin_birthday_stats')));
}

async function exactCount(
  query: PromiseLike<{ count: number | null; error: unknown }>,
): Promise<number> {
  const { count, error } = await query;
  if (error) throw toApiError(error);
  return count ?? 0;
}

const countAll = (table: 'members' | 'ads' | 'rewards') =>
  exactCount(getSupabase().from(table).select('*', { count: 'exact', head: true }));

export interface AdminOverview {
  stats: AdminShareStats;
  members: number;
  newMembers: number;
  registered: number;
  banned: number;
  ads: number;
  rewards: number;
  notifications: NotificationRow[];
}

export async function getOverview(): Promise<AdminOverview> {
  const [stats, members, newMembers, registered, ads, rewards, notifications] = await Promise.all([
    getShareStatsAdmin(),
    countAll('members'),
    exactCount(
      getSupabase().from('members').select('*', { count: 'exact', head: true }).eq('is_new', true),
    ),
    getRegistered({ offset: 0, limit: 1 }),
    countAll('ads'),
    countAll('rewards'),
    listNotifications(3),
  ]);
  return {
    stats,
    members,
    newMembers,
    registered: registered.total,
    banned: registered.banned,
    ads,
    rewards,
    notifications,
  };
}

// ---------------------------------------------------------------------------
// Registered members (server-side paging)
// ---------------------------------------------------------------------------

const registeredSchema = z.object({
  total: z.coerce.number(),
  banned: z.coerce.number(),
  rows: z.array(
    z.object({
      name: z.string(),
      phone: z.string(),
      avatar: z.string().nullish(),
      governorate: z.string().nullish(),
      registered_at: z.string().nullish(),
      points: z.coerce.number(),
      invited_by: z.string().nullish(),
      banned_until: z.string().nullish(),
      ban_reason: z.string().nullish(),
    }),
  ),
});
export type RegisteredPage = z.infer<typeof registeredSchema>;
export type RegisteredMember = RegisteredPage['rows'][number];

export async function getRegistered(opts: {
  search?: string;
  governorate?: string;
  offset: number;
  limit: number;
}): Promise<RegisteredPage> {
  return registeredSchema.parse(
    await call(
      getSupabase().rpc('admin_registered', {
        p_search: opts.search ?? '',
        p_gov: opts.governorate ?? '',
        p_offset: opts.offset,
        p_limit: opts.limit,
      }),
    ),
  );
}

const advertiserRowSchema = registeredSchema.shape.rows.element.extend({
  id: z.string(),
  ads_total: z.coerce.number(),
  ads_published: z.coerce.number(),
  ads_pending: z.coerce.number(),
  views: z.coerce.number(),
  followers: z.coerce.number(),
  coupons: z.coerce.number(),
  rewards: z.coerce.number(),
});
const advertisersSchema = z.object({
  total: z.coerce.number(),
  rows: z.array(advertiserRowSchema),
});
export type AdvertiserMember = z.infer<typeof advertiserRowSchema>;

/** Members who may advertise, with their numbers (ads, views, followers, coupons, prizes). */
export async function getAdvertisers(opts: {
  search?: string;
  offset: number;
  limit: number;
}): Promise<z.infer<typeof advertisersSchema>> {
  return advertisersSchema.parse(
    await call(
      getSupabase().rpc('admin_advertisers', {
        p_search: opts.search ?? '',
        p_offset: opts.offset,
        p_limit: opts.limit,
      }),
    ),
  );
}

export type MemberAction = 'ban' | 'unban' | 'logout' | 'reset_pin' | 'delete';

export async function memberAction(
  phone: string,
  action: MemberAction,
  days = 0,
  reason = '',
): Promise<void> {
  await call(
    getSupabase().rpc('admin_member_action', {
      p_phone: phone,
      p_action: action,
      p_days: days,
      p_reason: reason,
    }),
  );
}

// ---------------------------------------------------------------------------
// All numbers (members table, admin RLS), paged on the server
// ---------------------------------------------------------------------------

const MEMBER_COLUMNS = 'id, name, phone, invited_by, is_new, created_at, registered_at, points';

/** PostgREST `or` filter values must not contain its syntax characters. */
export const sanitizeSearch = (q: string) => q.replace(/[,()*%\\]/g, ' ').trim();

export async function listMembers(opts: {
  search?: string;
  onlyNew?: boolean;
  offset: number;
  limit: number;
}) {
  let q = getSupabase().from('members').select(MEMBER_COLUMNS, { count: 'exact' });
  const search = sanitizeSearch(opts.search ?? '');
  if (search) q = q.or(`name.ilike.*${search}*,phone.ilike.*${search}*`);
  if (opts.onlyNew) q = q.eq('is_new', true);
  const { data, count, error } = await q
    .order('created_at', { ascending: false })
    .range(opts.offset, opts.offset + opts.limit - 1);
  if (error) throw toApiError(error);
  return { rows: data as MemberRow[], total: count ?? 0 };
}

/** Every number, fetched page by page (for the CSV export the admin asks for). */
export async function listAllMembers(): Promise<MemberRow[]> {
  const all: MemberRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { rows } = await listMembers({ offset, limit: 1000 });
    all.push(...rows);
    if (rows.length < 1000) return all;
  }
}

export async function markAllSeen(): Promise<void> {
  await call(getSupabase().from('members').update({ is_new: false }).eq('is_new', true));
}

export async function addMember(name: string, phone: string): Promise<void> {
  await call(getSupabase().from('members').insert({ name, phone, invited_by: 'الإدارة' }));
}

// ---------------------------------------------------------------------------
// Ads (+ files in the public `ads` bucket)
// ---------------------------------------------------------------------------

export async function listAdsAdmin(): Promise<AdRow[]> {
  return (
    (await call(
      getSupabase()
        .from('ads')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false }),
    )) ?? []
  );
}

export type AdInput = Pick<
  AdRow,
  | 'url'
  | 'link'
  | 'media_type'
  | 'title'
  | 'description'
  | 'expires_at'
  | 'category_id'
  | 'governorate'
> &
  Partial<Pick<AdRow, 'poster_url'>>;

/**
 * Runs a write with the poster, and again without it when the database doesn't have the
 * column yet (posters migration not applied): the ad is saved either way.
 */
async function withoutPosterIfMissing<T extends { poster_url?: string }>(
  row: T,
  write: (row: T) => Promise<void>,
): Promise<void> {
  try {
    await write(row);
  } catch (e) {
    if (!('poster_url' in row) || !isMissingRpc(e)) throw e;
    const rest = { ...row };
    delete rest.poster_url;
    await write(rest);
  }
}

export async function createAd(input: AdInput, sortOrder: number): Promise<void> {
  await withoutPosterIfMissing(
    { ...input, sort_order: sortOrder, status: 'published' },
    async (row) => {
      await call(getSupabase().from('ads').insert(row));
    },
  );
}

export async function updateAd(id: string, patch: Partial<AdRow>): Promise<void> {
  await withoutPosterIfMissing(patch, async (row) => {
    await call(getSupabase().from('ads').update(row).eq('id', id));
  });
}

const BUCKET_MARK = '/storage/v1/object/public/ads/';

/** Path inside the `ads` bucket for files we uploaded, or null for external URLs. */
export function bucketPath(url: string): string | null {
  const i = url.indexOf(BUCKET_MARK);
  return i === -1
    ? null
    : decodeURIComponent(url.slice(i + BUCKET_MARK.length).split('?')[0] ?? '');
}

export async function deleteAd(ad: AdRow): Promise<void> {
  await call(getSupabase().from('ads').delete().eq('id', ad.id));
  const path = bucketPath(ad.url);
  if (path) await getSupabase().storage.from('ads').remove([path]);
}

export async function uploadAdFile(file: Blob, extension: string): Promise<string> {
  if (mediaUploadUrl()) {
    const ticket = await call(getSupabase().rpc('admin_request_upload', { p_ext: extension }));
    if (!ticket) throw new ApiError('upload-ticket-missing');
    return putMediaFile(ticket, file);
  }
  const path = `admin/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${extension}`;
  const { error } = await getSupabase()
    .storage.from('ads')
    .upload(path, file, {
      contentType: file.type || undefined,
      cacheControl: '31536000',
      upsert: false,
    });
  if (error) throw new ApiError(error.message);
  return getSupabase().storage.from('ads').getPublicUrl(path).data.publicUrl;
}

// ---------------------------------------------------------------------------
// Rewards and draws
// ---------------------------------------------------------------------------

export async function listRewardsAdmin(): Promise<RewardRow[]> {
  return (
    (await call(
      getSupabase()
        .from('rewards')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at'),
    )) ?? []
  );
}

export type RewardInput = Pick<
  RewardRow,
  | 'title'
  | 'description'
  | 'points'
  | 'min_participants'
  | 'winners_count'
  | 'sponsor_name'
  | 'deduct_points'
  | 'countdown_minutes'
  | 'ad_id'
  | 'live_only'
  | 'cash'
>;

export async function saveReward(
  id: string | null,
  input: RewardInput,
  secret: { codes: string; link: string },
  sortOrder: number,
): Promise<void> {
  let rewardId = id;
  if (rewardId) {
    await call(getSupabase().from('rewards').update(input).eq('id', rewardId));
  } else {
    const row = await call(
      getSupabase()
        .from('rewards')
        .insert({ ...input, sort_order: sortOrder })
        .select('id')
        .single(),
    );
    if (!row) throw new ApiError('');
    rewardId = row.id;
  }
  await call(
    getSupabase()
      .from('reward_secrets')
      .upsert(
        { reward_id: rewardId, prize_codes: secret.codes, prize_link: secret.link },
        { onConflict: 'reward_id' },
      ),
  );
}

export async function deleteReward(id: string): Promise<void> {
  await call(getSupabase().from('rewards').delete().eq('id', id));
}

const adminDrawSchema = z.object({
  reward_id: z.string(),
  status: z.enum(['open', 'counting', 'drawn', 'cancelled']),
  joined: z.coerce.number(),
  min: z.coerce.number(),
  draw_at: z.string().nullish(),
  drawn_at: z.string().nullish(),
  codes: z.string(),
  link: z.string(),
  winners_full: z.array(
    z.object({
      rank: z.coerce.number(),
      name: z.string(),
      phone: z.string(),
      code: z.string(),
      claimed: z.boolean(),
    }),
  ),
  entries: z.array(z.object({ name: z.string(), phone: z.string(), at: z.string() })),
});
export type AdminDraw = z.infer<typeof adminDrawSchema>;

export async function getAdminDraws(): Promise<{ clockOffset: number; items: AdminDraw[] }> {
  const raw = z
    .object({ now: z.string(), items: z.array(adminDrawSchema) })
    .parse(await call(getSupabase().rpc('admin_draws')));
  return { clockOffset: Date.parse(raw.now) - Date.now(), items: raw.items };
}

export async function drawAction(
  rewardId: string,
  action: 'draw_now' | 'new_round',
): Promise<void> {
  await call(getSupabase().rpc('admin_draw_action', { p_reward_id: rewardId, p_action: action }));
}

// ---------------------------------------------------------------------------
// Notifications and settings
// ---------------------------------------------------------------------------

export async function listNotifications(limit = 100): Promise<NotificationRow[]> {
  return (
    (await call(
      getSupabase()
        .from('admin_notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit),
    )) ?? []
  );
}

/** Delete one admin notice. */
export async function deleteNotification(id: string): Promise<void> {
  await call(getSupabase().from('admin_notifications').delete().eq('id', id));
}

/** A message to every registered member (pushed in waves). Returns how many got it. */
export async function broadcast(
  title: string,
  body: string,
  advertiserId: string | null = null,
  onHome: { button?: string; label?: string; url?: string } | null = null,
): Promise<number> {
  // With an advertiser, the notice carries their name, follow and shortcut buttons.
  // Without one (null) it is a plain notice, exactly like the older version.
  // onHome: members also see it once as a card on Home (with an optional button), until they
  // close it or tap the button.
  const n = await call(
    getSupabase().rpc('admin_broadcast_v3', {
      p_title: title,
      p_body: body,
      ...(advertiserId ? { p_advertiser_id: advertiserId } : {}),
      ...(onHome
        ? {
            p_on_home: true,
            ...(onHome.button ? { p_button: onHome.button } : {}),
            ...(onHome.label ? { p_button_label: onHome.label } : {}),
            ...(onHome.url ? { p_button_url: onHome.url } : {}),
          }
        : {}),
    }),
  );
  return n ?? 0;
}

export interface AdvertiserChoice {
  id: string;
  name: string;
  governorate: string;
}

/** The advertisers the admin can promote in a notice. */
export async function listAdvertisersAdmin(): Promise<AdvertiserChoice[]> {
  return (
    (await call(
      getSupabase()
        .from('members')
        .select('id, name, governorate')
        .eq('can_advertise', true)
        .order('name')
        .limit(500),
    )) ?? []
  );
}

/** Add (positive) or take (negative) points; the member sees the reason. Returns the balance. */
export async function adjustPoints(phone: string, delta: number, reason: string): Promise<number> {
  const n = await call(
    getSupabase().rpc('admin_adjust_points', { p_phone: phone, p_delta: delta, p_reason: reason }),
  );
  return n ?? 0;
}

export async function clearNotifications(): Promise<void> {
  // PostgREST needs a filter on delete; this one matches every row.
  await call(getSupabase().from('admin_notifications').delete().gte('created_at', '1970-01-01'));
}

export const SETTING_KEYS = [
  'admin_phone',
  'public_url',
  'points_per_contact',
  'points_per_open',
  'points_per_signup',
  'welcome_points',
  'daily_points_cap',
  'member_content_needs_approval',
  'advertiser_min_reward_points',
  'points_per_checkin',
  'streak_bonus',
  'points_per_share',
  'leaderboard_prize',
  'coupon_daily_limit',
] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];
export type SettingsValues = Record<SettingKey, string>;

export async function getSettings(): Promise<SettingsValues> {
  const rows =
    (await call(
      getSupabase()
        .from('settings')
        .select('key, value')
        .in('key', [...SETTING_KEYS]),
    )) ?? [];
  const values = Object.fromEntries(SETTING_KEYS.map((k) => [k, ''])) as SettingsValues;
  for (const row of rows) {
    if ((SETTING_KEYS as readonly string[]).includes(row.key)) {
      values[row.key as SettingKey] =
        typeof row.value === 'string' ? row.value : JSON.stringify(row.value);
    }
  }
  return values;
}

/** Numbers are stored as JSON numbers, text as JSON strings (same as the current data). */
export async function saveSettings(values: SettingsValues): Promise<void> {
  const numeric = new Set<SettingKey>([
    'points_per_contact',
    'points_per_open',
    'points_per_signup',
    'welcome_points',
    'daily_points_cap',
    'advertiser_min_reward_points',
    'points_per_checkin',
    'streak_bonus',
    'points_per_share',
    'coupon_daily_limit',
  ]);
  const rows = SETTING_KEYS.map((key) => ({
    key,
    value:
      key === 'member_content_needs_approval'
        ? values[key] !== 'false'
        : numeric.has(key)
          ? Number(values[key])
          : values[key],
  }));
  await call(getSupabase().from('settings').upsert(rows, { onConflict: 'key' }));
}

// ---------------------------------------------------------------------------
// Advertisers and reward creators
// ---------------------------------------------------------------------------

export interface MemberRolesRow {
  phone: string;
  can_advertise: boolean;
  can_create_rewards: boolean;
  can_create_coupons: boolean;
}

/** Roles of the given members (admin reads members directly under RLS). */
export async function getMemberRoles(phones: readonly string[]): Promise<MemberRolesRow[]> {
  if (!phones.length) return [];
  return (
    (await call(
      getSupabase()
        .from('members')
        .select('phone, can_advertise, can_create_rewards, can_create_coupons')
        .in('phone', [...phones]),
    )) ?? []
  );
}

/** Grant or withdraw a role; null leaves it as it is. */
export async function setMemberRoles(
  phone: string,
  roles: { advertise?: boolean; rewards?: boolean; coupons?: boolean },
): Promise<void> {
  await call(
    getSupabase().rpc('admin_set_member_roles_v2', {
      p_phone: phone,
      // null keeps the current value (see the SQL function).
      p_advertise: (roles.advertise ?? null) as unknown as boolean,
      p_rewards: (roles.rewards ?? null) as unknown as boolean,
      p_coupons: (roles.coupons ?? null) as unknown as boolean,
    }),
  );
}

export interface OwnerInfo {
  phone: string;
  name: string;
  governorate: string;
  avatar: string;
}

/** Name, governorate and photo of the members who own ads or rewards. */
export async function getOwners(phones: readonly string[]): Promise<Record<string, OwnerInfo>> {
  const unique = [...new Set(phones.filter(Boolean))];
  if (!unique.length) return {};
  const rows =
    (await call(
      getSupabase().from('members').select('phone, name, governorate, avatar').in('phone', unique),
    )) ?? [];
  return Object.fromEntries(rows.map((r) => [r.phone, r]));
}

export type RewardRequestRow = Tables['reward_requests']['Row'];

export async function listRewardRequests(): Promise<RewardRequestRow[]> {
  return (
    (await call(
      getSupabase()
        .from('reward_requests')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
    )) ?? []
  );
}

export async function reviewRewardRequest(id: string, approve: boolean, note = ''): Promise<void> {
  await call(
    getSupabase().rpc('admin_review_reward_request', {
      p_id: id,
      p_approve: approve,
      p_note: note,
    }),
  );
}

/** Approve (publish) or reject an advertiser's ad, with an optional reason. */
export async function reviewAd(id: string, approve: boolean, note = ''): Promise<void> {
  await call(
    getSupabase()
      .from('ads')
      .update({
        status: approve ? 'published' : 'rejected',
        review_note: approve ? '' : note.trim(),
      })
      .eq('id', id),
  );
}

// ---------------------------------------------------------------------------
// Coupons and fraud signals
// ---------------------------------------------------------------------------

export type CouponRow = Tables['coupons']['Row'];

export async function listCouponsAdmin(): Promise<CouponRow[]> {
  return (
    (await call(
      getSupabase()
        .from('coupons')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200),
    )) ?? []
  );
}

export interface AdminCouponInput {
  title: string;
  description: string;
  points_cost: number;
  quantity: number;
  expires_at: string | null;
  /** The ad it is linked to (its button on the home page); null = none. */
  ad_id: string | null;
  /** Only members of this governorate can buy it; '' = all of Egypt. */
  governorate: string;
}

/** The admin's own coupon: live at once. */
export async function createCouponAdmin(input: AdminCouponInput): Promise<void> {
  await call(
    getSupabase()
      .from('coupons')
      .insert({ ...input, remaining: input.quantity, status: 'published' }),
  );
}

export async function reviewCoupon(id: string, approve: boolean, note = ''): Promise<void> {
  await call(
    getSupabase()
      .from('coupons')
      .update({
        status: approve ? 'published' : 'rejected',
        review_note: approve ? '' : note.trim(),
      })
      .eq('id', id),
  );
}

/** Edit a coupon. The codes already sold stay sold: remaining = new quantity - sold. */
export async function updateCouponAdmin(
  coupon: CouponRow,
  input: AdminCouponInput,
  sold: number,
): Promise<void> {
  await call(
    getSupabase()
      .from('coupons')
      .update({ ...input, remaining: Math.max(0, input.quantity - sold) })
      .eq('id', coupon.id),
  );
}

/**
 * Delete a coupon. `refund` is set when buyers still wait for theirs: true gives them their points
 * back. Left out, the database refuses if somebody bought it in the meantime.
 */
export async function deleteCouponAdmin(id: string, refund?: boolean): Promise<void> {
  await call(
    refund === undefined
      ? getSupabase().rpc('admin_delete_coupon', { p_id: id })
      : getSupabase().rpc('admin_delete_coupon_v2', { p_id: id, p_refund: refund }),
  );
}

const couponStatsSchema = z.array(
  z.object({
    id: z.string(),
    round: z.coerce.number(),
    bought: z.coerce.number(),
    delivered: z.coerce.number(),
    pending_all: z.coerce.number(),
    avg_minutes: z.coerce.number().nullable().default(null),
    good: z.coerce.number().default(0),
    bad: z.coerce.number().default(0),
  }),
);
export type CouponStats = z.infer<typeof couponStatsSchema>[number];

/** Real buyers / delivered counts of each coupon's current round. */
export async function getCouponStats(): Promise<Record<string, CouponStats>> {
  const rows = couponStatsSchema.parse(await call(getSupabase().rpc('admin_coupon_stats')));
  return Object.fromEntries(rows.map((r) => [r.id, r]));
}

/** «جولة جديدة»: same coupon again, once every buyer got theirs. */
export async function newCouponRound(
  id: string,
  quantity: number,
  expiresAt: string,
): Promise<void> {
  await call(
    getSupabase().rpc('admin_coupon_new_round', {
      p_id: id,
      p_quantity: quantity,
      p_expires_at: expiresAt,
    }),
  );
}

export type CouponBuyer = Tables['coupon_redemptions']['Row'];

/** Who bought a coupon, newest first. */
export async function listCouponBuyers(couponId: string, round: number): Promise<CouponBuyer[]> {
  return (
    (await call(
      getSupabase()
        .from('coupon_redemptions')
        .select('*')
        .eq('coupon_id', couponId)
        .eq('round', round)
        .order('created_at', { ascending: false })
        .limit(500),
    )) ?? []
  );
}

/** The admin hands over a bought coupon («تم التسليم»). */
export async function adminDeliverCoupon(redemptionId: string): Promise<void> {
  await call(getSupabase().rpc('admin_deliver_coupon', { p_redemption_id: redemptionId }));
}

/** Hands over many codes at once (the ones already handed over are skipped). */
export async function adminDeliverCoupons(redemptionIds: string[]): Promise<void> {
  await call(getSupabase().rpc('admin_deliver_coupons', { p_redemption_ids: redemptionIds }));
}

/** Stop selling a coupon now (codes already bought stay valid). */
export async function stopCoupon(id: string): Promise<void> {
  await call(getSupabase().from('coupons').update({ remaining: 0 }).eq('id', id));
}

const signalRow = z.record(z.string(), z.unknown());
const fraudSchema = z.object({
  same_network_signups: z.array(signalRow),
  unanswered_contacts: z.array(signalRow),
  capped_often: z.array(signalRow),
  busy_networks: z.array(signalRow),
});
export type FraudSignals = z.infer<typeof fraudSchema>;

export async function getFraudSignals(): Promise<FraudSignals> {
  return fraudSchema.parse(await call(getSupabase().rpc('admin_fraud_signals')));
}

// ---------------------------------------------------------------------------
// «أعلن معانا» requests and ad categories
// ---------------------------------------------------------------------------

export type AdvertiserRequestRow = Tables['advertiser_requests']['Row'];
export type CategoryRow = Tables['ad_categories']['Row'];

/** Requests to become an advertiser, newest first (the waiting ones are sorted up by the UI). */
export async function listAdvertiserRequests(): Promise<AdvertiserRequestRow[]> {
  return (
    (await call(
      getSupabase()
        .from('advertiser_requests')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200),
    )) ?? []
  );
}

export async function reviewAdvertiserRequest(
  id: string,
  approve: boolean,
  note = '',
): Promise<void> {
  await call(
    getSupabase().rpc('admin_review_advertiser_request', {
      p_id: id,
      p_approve: approve,
      p_note: note,
    }),
  );
}

/** Every category, live and suggested, in display order. */
export async function listCategoriesAdmin(): Promise<CategoryRow[]> {
  return (
    (await call(
      getSupabase()
        .from('ad_categories')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
    )) ?? []
  );
}

export async function createCategory(
  name: string,
  color: string,
  sortOrder: number,
): Promise<string> {
  const row = await call(
    getSupabase()
      .from('ad_categories')
      .insert({ name: name.trim(), color, sort_order: sortOrder, status: 'active' })
      .select('id')
      .single(),
  );
  return row?.id ?? '';
}

/** The id of a category by name, made (live) when there is none; for the admin's ad form. */
export async function categoryIdFor(name: string, color: string): Promise<string> {
  const clean = name.trim().replace(/\s+/g, ' ');
  const all = await listCategoriesAdmin();
  const found = all.find((c) => c.name.trim().toLowerCase() === clean.toLowerCase());
  if (found) {
    if (found.status !== 'active') await updateCategory(found.id, { status: 'active' });
    return found.id;
  }
  return createCategory(clean, color, Math.max(0, ...all.map((c) => c.sort_order)) + 1);
}

export async function updateCategory(
  id: string,
  patch: Partial<Pick<CategoryRow, 'name' | 'color' | 'status' | 'sort_order'>>,
): Promise<void> {
  await call(getSupabase().from('ad_categories').update(patch).eq('id', id));
}

/** Deleting a category leaves its ads without one (they stay in «الكل»). */
export async function deleteCategory(id: string): Promise<void> {
  await call(getSupabase().from('ad_categories').delete().eq('id', id));
}

/** Switch the whole «ميلادي» feature on or off (settings.birthday_enabled). */
export async function setBirthdayEnabled(on: boolean): Promise<void> {
  await call(
    getSupabase()
      .from('settings')
      .upsert([{ key: 'birthday_enabled', value: on ? 1 : 0 }], { onConflict: 'key' }),
  );
}

/** Clears a wrong birthday so the member can enter it again. */
export async function resetMemberBirthday(phone: string): Promise<void> {
  await call(getSupabase().rpc('admin_reset_birthday', { p_phone: phone }));
}

// ---------------------------------------------------------------------------
// «أونلاين دلوقتي»
// ---------------------------------------------------------------------------

const onlineSchema = z.object({
  members: z.array(
    registeredSchema.shape.rows.element.extend({
      id: z.string(),
      has_avatar: z.boolean(),
      last_seen: z.string(),
    }),
  ),
  /** Devices with the app open that are not members above (people without an account). */
  visitors: z.coerce.number(),
  minutes: z.coerce.number(),
});
export type OnlineNow = z.infer<typeof onlineSchema>;
export type OnlineMember = OnlineNow['members'][number];

/** Members who used the app in the last few minutes (from the time counter), newest first. */
export async function getOnlineMembers(minutes = 5): Promise<OnlineNow> {
  return onlineSchema.parse(
    await call(getSupabase().rpc('admin_online_members', { p_minutes: minutes })),
  );
}

/** Profile photos by member id (at most 50 per call); members without one are left out. */
export async function getMemberAvatars(ids: readonly string[]): Promise<Record<string, string>> {
  return z
    .record(z.string(), z.string())
    .parse(await call(getSupabase().rpc('admin_member_avatars', { p_ids: [...ids] })));
}

/** A notice (and a push on the phone) to one member. */
export async function notifyMember(phone: string, title: string, body: string): Promise<void> {
  await call(
    getSupabase().rpc('admin_notify_member', { p_phone: phone, p_title: title, p_body: body }),
  );
}
