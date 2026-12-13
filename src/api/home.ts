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
  /** Still picture of a video ad, shown until its first frame ('' = none, e.g. older ads). */
  poster: string;
  title: string;
  description: string;
  /** The member who published it; null for the admin's own ads. */
  advertiser: Advertiser | null;
  /** Its category (tabs on the home page); null when none. */
  category: AdCategory | null;
  /** Governorate it is shown in; '' = all of Egypt. */
  governorate: string;
  /** When it was created (ISO). */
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

/** One ad of the feed: no photos, they come once per advertiser (advertiser_avatars). */
const feedRowShape = {
  ...adRowShape,
  advertiser: z
    .object({
      id: z.string(),
      name: z.string(),
      governorate: z.string(),
      has_avatar: z.boolean(),
    })
    .nullable(),
};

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

/** The feed (ads_feed_v4): ads with category, governorate, creation time, linked prize and
 * coupon. The older ads_feed … ads_feed_v3 stay in the database for old app versions only. */
const feedSchema = z.object({
  ads: z.array(
    z.object({
      ...feedRowShape,
      created_at: z.string(),
      category_id: z.string().nullable(),
      governorate: z.string(),
      reward_id: z.string().nullable(),
      coupon_id: z.string().nullable(),
      // Older databases (before the posters migration) don't send it.
      poster_url: z.string().default(''),
    }),
  ),
  categories: z.array(z.object({ id: z.string(), name: z.string(), color: z.string() })),
});

/** An ad as the feed sends it, plus what getAdExtras() fills in later. */
export interface FeedAd extends Ad {
  /** The advertiser has a photo that isn't loaded yet (see getAdExtras). */
  avatarPending: boolean;
}

/**
 * Live ads in the admin's order, each with its advertiser (published and not expired only).
 * Returns right after the feed: photos and share-link resolving come from getAdExtras(), so
 * a slow photo call or a slow Facebook link never holds the ads (and their videos) back.
 */
export async function getAds(): Promise<FeedAd[]> {
  const feed = feedSchema.parse(await call(getSupabase().rpc('ads_feed_v4')));
  const categories = new Map(feed.categories.map((c) => [c.id, c]));
  const now = Date.now();
  return feed.ads
    .filter((r) => !r.expires_at || new Date(r.expires_at).getTime() > now)
    .map((r): FeedAd => {
      const cached = r.advertiser ? avatarCache.get(r.advertiser.id) : undefined;
      return {
        id: r.id,
        url: r.url,
        link: r.link,
        mediaType: r.media_type === 'image' || r.media_type === 'video' ? r.media_type : '',
        poster: r.media_type === 'video' ? r.poster_url : '',
        title: r.title,
        description: r.description,
        advertiser: r.advertiser
          ? {
              id: r.advertiser.id,
              name: r.advertiser.name,
              governorate: r.advertiser.governorate,
              avatar: cached ?? '',
            }
          : null,
        avatarPending: Boolean(r.advertiser?.has_avatar && cached === undefined),
        category: r.category_id ? (categories.get(r.category_id) ?? null) : null,
        governorate: r.governorate,
        createdAt: r.created_at,
        rewardId: r.reward_id,
        couponId: r.coupon_id,
      };
    });
}

/** What the feed needs after it is on screen: advertiser photos and followed share links. */
export interface AdExtras {
  /** Advertiser id → photo (data URL, '' for none). */
  avatars: Record<string, string>;
  /** Ad id → the video's real address (only for share links that needed following). */
  urls: Record<string, string>;
}

/** Ids of the work getAdExtras() has to do for these ads ('' when there is none). */
export function adExtrasKey(ads: readonly FeedAd[]): string {
  const avatars = ads.flatMap((a) =>
    a.avatarPending && a.advertiser?.id ? [a.advertiser.id] : [],
  );
  const links = ads.flatMap((a) => (needsResolve(a.url) ? [a.id] : []));
  if (!avatars.length && !links.length) return '';
  return `${[...new Set(avatars)].sort().join(',')}|${links.sort().join(',')}`;
}

export async function getAdExtras(ads: readonly FeedAd[]): Promise<AdExtras> {
  const ids = ads.flatMap((a) => (a.avatarPending && a.advertiser?.id ? [a.advertiser.id] : []));
  // Share links saved before they could be followed (the endpoint caches the answer).
  const [, resolved] = await Promise.all([
    loadAvatars(ids),
    Promise.all(
      ads.map(async (ad) =>
        needsResolve(ad.url) ? ([ad.id, await resolveAdLink(ad.url)] as const) : null,
      ),
    ),
  ]);
  const avatars: Record<string, string> = {};
  for (const id of ids) avatars[id] = avatarCache.get(id) ?? '';
  const urls: Record<string, string> = {};
  for (const r of resolved) if (r && r[1] !== '') urls[r[0]] = r[1];
  return { avatars, urls };
}

/** The feed with its photos and followed links filled in (same objects when nothing changes). */
export function withAdExtras(ads: readonly FeedAd[], extras: AdExtras | undefined): Ad[] {
  if (!extras) return [...ads];
  return ads.map((ad) => {
    const url = extras.urls[ad.id];
    const avatar = ad.advertiser?.id ? extras.avatars[ad.advertiser.id] : undefined;
    if (url === undefined && (avatar === undefined || !ad.advertiser)) return ad;
    return {
      ...ad,
      url: url ?? ad.url,
      advertiser:
        ad.advertiser && avatar !== undefined ? { ...ad.advertiser, avatar } : ad.advertiser,
    };
  });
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

const homeFaceSchema = z.object({
  /** online = using the app now; admin/author wrote a «خاطرة» (post); comment/react took part. */
  kind: z.enum(['online', 'admin', 'author', 'comment', 'react']),
  id: z.string(),
  name: z.string(),
  avatar: z.string().default(''),
  post: z.string().nullable().default(null),
  /** A «خاطرة» face whose author is also online now (the green dot on the ring). */
  online: z.boolean().default(false),
});
export type HomeFace = z.infer<typeof homeFaceSchema>;

/** The faces strip above the ads: who is online, then up to 50 from «خواطر» (home_faces). */
export async function getHomeFaces(phone: string): Promise<HomeFace[]> {
  return z
    .array(homeFaceSchema)
    .parse((await call(getSupabase().rpc('home_faces', { p_phone: phone }))) ?? []);
}
