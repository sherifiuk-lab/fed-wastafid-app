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

export interface Ad {
  id: string;
  url: string;
  link: string;
  mediaType: '' | 'image' | 'video';
  title: string;
  description: string;
  /** The member who published it; null for the admin's own ads. */
  advertiser: Advertiser | null;
}

const feedSchema = z.array(
  z.object({
    id: z.string(),
    url: z.string(),
    link: z.string(),
    media_type: z.string(),
    title: z.string(),
    description: z.string(),
    expires_at: z.string().nullable(),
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

/** Live ads in the admin's order, each with its advertiser (published and not expired only). */
export async function getAds(): Promise<Ad[]> {
  const rows = feedSchema.parse(await call(getSupabase().rpc('ads_feed')));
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
});

export interface SendToAdminResult {
  added: number;
  earned: number;
  points: number | null;
  known: string[];
}

/** Sends numbers to the admin in chunks (the RPC accepts up to 500 per call). */
export async function sendToAdmin(
  phone: string,
  contacts: readonly { name: string; phone: string }[],
): Promise<SendToAdminResult> {
  const total: SendToAdminResult = { added: 0, earned: 0, points: null, known: [] };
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
});

export type CommunityStats = z.infer<typeof communityStatsSchema>;

/** Community size for the home page: all numbers, accounts, and distinct link visitors. */
export async function getCommunityStats(): Promise<CommunityStats> {
  return communityStatsSchema.parse(await call(getSupabase().rpc('community_stats')));
}
