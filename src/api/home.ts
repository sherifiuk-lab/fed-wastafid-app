import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';
import { resolveAdLink } from './media';
import { needsResolve } from '@/lib/ads';

export interface Advertiser {
  /** Public id for the advertiser's page (older databases don't send it). */
  id?: string | undefined;
  name: string;
  /** Small data-URL photo, or '' for none. */
  avatar: string;
  governorate: string;
}

export interface AdCategory {
  id: string;
  name: string;
  /** #rrggbb, white text reads on it. */
  color: string;
}

export interface Ad {
  id: string;
  url: string;
  link: string;
  mediaType: '' | 'image' | 'video';
  title: string;
  description: string;
  /** The member who published it; null for the admin's own ads. */
  advertiser: Advertiser | null;
  /** Its category (tabs on the home page); null when none or an older database. */
  category: AdCategory | null;
  /** Governorate it is shown in; '' = all of Egypt. */
  governorate: string;
  /** When it was created (ISO); '' from older databases. */
  createdAt: string;
  /** The prize draw / coupon this ad leads to (set by the advertiser or the admin). */
  rewardId: string | null;
  couponId: string | null;
}

const adRowShape = {
  id: z.string(),
  url: z.string(),
  link: z.string(),
  media_type: z.string(),
  title: z.string(),
  description: z.string(),
  expires_at: z.string().nullable(),
};

/** The old feed (ads_feed): every ad carries its advertiser's photo. */
const feedSchema = z.array(
  z.object({
    ...adRowShape,
    advertiser: z
      .object({
        id: z.string().optional(),
        name: z.string(),
        avatar: z.string(),
        governorate: z.string(),
      })
      .nullable(),
  }),
);

/** The light feed (ads_feed_v2): no photos, they come once per advertiser. */
const feedV2Schema = z.array(
  z.object({
    ...adRowShape,
    advertiser: z
      .object({
        id: z.string(),
        name: z.string(),
        governorate: z.string(),
        has_avatar: z.boolean(),
      })
      .nullable(),
  }),
);

/** Advertiser photos already fetched in this session (id → data URL, '' for none). */
const avatarCache = new Map<string, string>();

/** Asks for the photos not seen yet, 50 advertisers per call. A failure just means no photo. */
async function loadAvatars(ids: readonly string[]): Promise<void> {
  const missing = [...new Set(ids)].filter((id) => !avatarCache.has(id));
  for (let i = 0; i < missing.length; i += 50) {
    const chunk = missing.slice(i, i + 50);
    try {
      const raw = await call(getSupabase().rpc('advertiser_avatars', { p_ids: chunk }));
      const found = z.record(z.string(), z.string()).parse(raw);
      for (const id of chunk) avatarCache.set(id, found[id] ?? '');
    } catch {
      return;
    }
  }
}

/** The feed with categories (ads_feed_v3): like v2, plus category, governorate, creation time. */
const feedV4Schema = z.object({
  ads: z.array(
    z.object({
      ...feedV2Schema.element.shape,
      created_at: z.string(),
      category_id: z.string().nullable(),
      governorate: z.string(),
      reward_id: z.string().nullable(),
      coupon_id: z.string().nullable(),
    }),
  ),
  categories: z.array(z.object({ id: z.string(), name: z.string(), color: z.string() })),
});

const feedV3Schema = z.object({
  ads: z.array(
    z.object({
      ...feedV2Schema.element.shape,
      created_at: z.string(),
      category_id: z.string().nullable(),
      governorate: z.string(),
    }),
  ),
  categories: z.array(z.object({ id: z.string(), name: z.string(), color: z.string() })),
});

type FeedRow = Omit<z.infer<typeof feedSchema>[number], 'advertiser'> & {
  advertiser: Advertiser | null;
  category?: AdCategory | null;
  governorate?: string;
  created_at?: string;
  reward_id?: string | null;
  coupon_id?: string | null;
};

type LightRow = z.infer<typeof feedV2Schema>[number] & {
  category?: AdCategory | null;
  governorate?: string;
  created_at?: string;
  reward_id?: string | null;
  coupon_id?: string | null;
};

/** The feed with categories, or the light feed on databases without it; null when the server
 * has neither yet. */
async function getLightFeed(): Promise<LightRow[] | null> {
  try {
    const v4 = feedV4Schema.parse(await call(getSupabase().rpc('ads_feed_v4')));
    const byId = new Map(v4.categories.map((c) => [c.id, c]));
    return v4.ads.map(({ category_id, ...r }) => ({
      ...r,
      category: category_id ? (byId.get(category_id) ?? null) : null,
    }));
  } catch {
    try {
      const v3 = feedV3Schema.parse(await call(getSupabase().rpc('ads_feed_v3')));
      const byId = new Map(v3.categories.map((c) => [c.id, c]));
      return v3.ads.map(({ category_id, ...r }) => ({
        ...r,
        category: category_id ? (byId.get(category_id) ?? null) : null,
      }));
    } catch {
      /* try the older feeds */
    }
    try {
      return feedV2Schema.parse(await call(getSupabase().rpc('ads_feed_v2')));
    } catch {
      return null;
    }
  }
}

/** The light feed plus the photos; null when the server doesn't have it yet. */
async function getFeedV2(): Promise<FeedRow[] | null> {
  const rows = await getLightFeed();
  if (!rows) return null;
  await loadAvatars(rows.flatMap((r) => (r.advertiser?.has_avatar ? [r.advertiser.id] : [])));
  return rows.map((r) => ({
    ...r,
    advertiser: r.advertiser
      ? {
          id: r.advertiser.id,
          name: r.advertiser.name,
          governorate: r.advertiser.governorate,
          avatar: avatarCache.get(r.advertiser.id) ?? '',
        }
      : null,
  }));
}

/** Live ads in the admin's order, each with its advertiser (published and not expired only). */
export async function getAds(): Promise<Ad[]> {
  // The light feed first; databases without it yet (or a hiccup) fall back to the old one.
  const rows: FeedRow[] =
    (await getFeedV2()) ?? feedSchema.parse(await call(getSupabase().rpc('ads_feed')));
  const now = Date.now();
  const ads = rows
    .filter((r) => !r.expires_at || new Date(r.expires_at).getTime() > now)
    .map((r): Ad => ({
      id: r.id,
      url: r.url,
      link: r.link,
      mediaType: r.media_type === 'image' || r.media_type === 'video' ? r.media_type : '',
      title: r.title,
      description: r.description,
      advertiser: r.advertiser,
      category: r.category ?? null,
      governorate: r.governorate ?? '',
      createdAt: r.created_at ?? '',
      rewardId: r.reward_id ?? null,
      couponId: r.coupon_id ?? null,
    }));
  // Share links saved before they could be followed (the endpoint caches the answer).
  return Promise.all(
    ads.map(async (ad) =>
      needsResolve(ad.url) ? { ...ad, url: await resolveAdLink(ad.url) } : ad,
    ),
  );
}

export interface RewardSummary {
  id: string;
  title: string;
  points: number;
}

export async function getRewardSummaries(): Promise<RewardSummary[]> {
  const rows = await call(
    getSupabase()
      .from('rewards')
      .select('id, title, points')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
  );
  return rows ?? [];
}

const shareStatsSchema = z.object({
  opens_total: z.coerce.number(),
  opens_today: z.coerce.number(),
  open_points: z.coerce.number(),
  signups: z.coerce.number(),
  signup_points: z.coerce.number(),
  points_today: z.coerce.number(),
  daily_cap: z.coerce.number(),
  contacts: z.coerce.number(),
  per_ad: z.record(z.string(), z.coerce.number()),
});
const contactsSentSchema = z.object({ sent: z.coerce.number(), per_contact: z.coerce.number() });

export interface ShareStats {
  opensTotal: number;
  signups: number;
  pointsToday: number;
  dailyCap: number;
  /** Opens of my link per ad id ('' = plain invite link). */
  perAd: Record<string, number>;
  /** Numbers I sent that reached the admin as new. */
  sentToAdmin: number;
  /** Points per new number sent to the admin. */
  perContact: number;
}

export async function getShareStats(phone: string): Promise<ShareStats> {
  const supabase = getSupabase();
  const [stats, sent] = await Promise.all([
    call(supabase.rpc('my_share_stats', { p_phone: phone })),
    call(supabase.rpc('my_contacts_sent', { p_phone: phone })),
  ]);
  const s = shareStatsSchema.parse(stats);
  const c = contactsSentSchema.parse(sent);
  return {
    opensTotal: s.opens_total,
    signups: s.signups,
    pointsToday: s.points_today,
    dailyCap: s.daily_cap,
    perAd: s.per_ad,
    sentToAdmin: c.sent,
    perContact: c.per_contact,
  };
}

/** Numbers the admin already has (registered or sent before): no contact points for them. */
export async function checkPhones(phones: readonly string[]): Promise<string[]> {
  const known: string[] = [];
  for (let i = 0; i < phones.length; i += 2000) {
    const chunk = phones.slice(i, i + 2000);
    const data = await call(getSupabase().rpc('check_phones', { p_phones: chunk }));
    known.push(...(data ?? []));
  }
  return known;
}

const addMembersSchema = z.object({
  added: z.coerce.number(),
  earned: z.coerce.number().optional(),
  points: z.coerce.number().nullable(),
  known: z.array(z.string()).default([]),
  capped: z.boolean().default(false),
});

export interface SendToAdminResult {
  added: number;
  earned: number;
  points: number | null;
  known: string[];
  /** The numbers were added, but today's points cap cut the points. */
  capped: boolean;
}

/** Sends numbers to the admin in chunks (the RPC accepts up to 500 per call). */
export async function sendToAdmin(
  phone: string,
  contacts: readonly { name: string; phone: string }[],
): Promise<SendToAdminResult> {
  const total: SendToAdminResult = { added: 0, earned: 0, points: null, known: [], capped: false };
  for (let i = 0; i < contacts.length; i += 400) {
    const chunk = contacts.slice(i, i + 400).map((c) => ({ name: c.name, phone: c.phone }));
    const raw = await call(
      getSupabase().rpc('add_members', { p_sender_phone: phone, p_contacts: chunk }),
    );
    const r = addMembersSchema.parse(raw);
    total.added += r.added;
    total.earned += r.earned ?? r.added;
    total.points = r.points;
    total.known.push(...r.known);
    total.capped ||= r.capped;
  }
  return total;
}

const trackOpenSchema = z.object({
  counted: z.boolean(),
  awarded: z.coerce.number().optional(),
  self: z.boolean().optional(),
});

/** Records that this device opened a member's link (the server decides on points). */
export async function trackOpen(refPhone: string, adId: string | null, device: string) {
  const raw = await call(
    getSupabase().rpc('track_open', {
      p_ref_phone: refPhone,
      // Generated types say string; the RPC accepts null for a plain invite link.
      p_ad_id: adId as string,
      p_device: device,
    }),
  );
  return trackOpenSchema.parse(raw);
}

const communityStatsSchema = z.object({
  members: z.coerce.number(),
  registered: z.coerce.number(),
  visitors: z.coerce.number(),
  /** Devices that pinged in the last 2.5 minutes (older databases don't send it). */
  online: z.coerce.number().optional(),
});

export type CommunityStats = z.infer<typeof communityStatsSchema>;

/** «أونلاين»: this device says it has the app open (ping_online). Errors are ignored by callers. */
export async function pingOnline(device: string): Promise<void> {
  await call(getSupabase().rpc('ping_online', { p_device: device }));
}

/** Community size for the home page: all numbers, accounts, link visitors, devices online. */
export async function getCommunityStats(): Promise<CommunityStats> {
  return communityStatsSchema.parse(await call(getSupabase().rpc('community_stats')));
}
