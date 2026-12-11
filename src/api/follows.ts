import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';

const cardSchema = z.object({
  id: z.string(),
  name: z.string(),
  avatar: z.string().default(''),
  governorate: z.string().default(''),
  following: z.boolean(),
  follows_me: z.boolean(),
  badge: z.string().nullable().default(null),
  source: z.string().optional(),
  mutual: z.coerce.number().optional(),
});
export type MemberCard = z.infer<typeof cardSchema>;

const followsSchema = z.object({
  followers_count: z.coerce.number(),
  following_count: z.coerce.number(),
  friends_count: z.coerce.number(),
  followers: z.array(cardSchema),
  following: z.array(cardSchema),
});
export type MyFollows = z.infer<typeof followsSchema>;

export async function getMyFollows(phone: string): Promise<MyFollows> {
  return followsSchema.parse(await call(getSupabase().rpc('my_follows', { p_phone: phone })));
}

export async function getFollowSuggestions(phone: string): Promise<MemberCard[]> {
  return z
    .array(cardSchema)
    .parse((await call(getSupabase().rpc('follow_suggestions', { p_phone: phone }))) ?? []);
}

/** Follow (on) or unfollow (off); returns the member's card with the new state. */
export async function followMember(phone: string, id: string, on: boolean): Promise<MemberCard> {
  return cardSchema.parse(
    await call(getSupabase().rpc('follow_member', { p_phone: phone, p_target: id, p_on: on })),
  );
}

export async function removeFollower(phone: string, id: string): Promise<void> {
  await call(getSupabase().rpc('remove_follower', { p_phone: phone, p_target: id }));
}

export async function blockMember(phone: string, id: string): Promise<void> {
  await call(getSupabase().rpc('block_member', { p_phone: phone, p_target: id, p_on: true }));
}

const profileCardSchema = cardSchema.extend({ me: z.boolean().default(false) });
export type ProfileCard = z.infer<typeof profileCardSchema>;

const profileSchema = profileCardSchema.extend({
  joined_at: z.string().nullable().default(null),
  birthday: z.boolean().default(false),
  followers_count: z.coerce.number(),
  following_count: z.coerce.number(),
  posts_count: z.coerce.number().default(0),
  tree: z.array(profileCardSchema),
});
export type MemberProfile = z.infer<typeof profileSchema>;

/** Another member's page: names, photo, follow counts and their «شجرة» (no phone numbers). */
export async function getMemberProfile(phone: string, id: string): Promise<MemberProfile> {
  return profileSchema.parse(
    await call(getSupabase().rpc('member_profile', { p_phone: phone, p_target: id })),
  );
}

/** «تابع الكل»: follows up to 50 members; returns how many were followed. */
export async function followMany(phone: string, ids: string[]): Promise<number> {
  const r = z
    .object({ followed: z.coerce.number() })
    .parse(await call(getSupabase().rpc('follow_many', { p_phone: phone, p_targets: ids })));
  return r.followed;
}

const followBackSchema = z.array(cardSchema.extend({ since: z.string() }));
export type FollowBackCard = z.infer<typeof followBackSchema>[number];

/** Who follows me and I don't follow back yet. */
export async function getFollowBack(phone: string): Promise<FollowBackCard[]> {
  return followBackSchema.parse(
    (await call(getSupabase().rpc('my_followback', { p_phone: phone }))) ?? [],
  );
}

const publicCardSchema = z.object({
  id: z.string(),
  name: z.string(),
  avatar: z.string().default(''),
  governorate: z.string().default(''),
  followers_count: z.coerce.number(),
  posts_count: z.coerce.number(),
  badge: z.string().nullable().default(null),
  tree_count: z.coerce.number().optional(),
});
export type PublicCard = z.infer<typeof publicCardSchema>;

/** What a shared profile link shows, before signing in (null: not available). */
/** A member's sharpest photo (the big copy, or the thumbnail for older photos), or ''. */
export async function getMemberPhoto(id: string): Promise<string> {
  return z
    .string()
    .catch('')
    .parse(await call(getSupabase().rpc('member_photo', { p_id: id })));
}

export async function getPublicCard(id: string): Promise<PublicCard | null> {
  return publicCardSchema
    .nullable()
    .parse(await call(getSupabase().rpc('public_member_card', { p_id: id })));
}

/** My own card for «شارك بروفايلك». */
export async function getMyShareCard(phone: string): Promise<PublicCard> {
  return publicCardSchema.parse(await call(getSupabase().rpc('my_share_card', { p_phone: phone })));
}

const boardSchema = z.object({
  scope: z.enum(['governorate', 'country']),
  governorate: z.string(),
  top: z.array(
    cardSchema.extend({
      rank: z.coerce.number(),
      gained: z.coerce.number(),
      followers: z.coerce.number(),
      me: z.boolean(),
    }),
  ),
  me: z.object({
    rank: z.coerce.number().nullable(),
    gained: z.coerce.number(),
    followers: z.coerce.number(),
    badge: z.string().nullable(),
    next: z.coerce.number().nullable(),
  }),
});
export type FollowBoard = z.infer<typeof boardSchema>;

/** «الأكثر متابعة»: new followers this month, my governorate or all Egypt. */
export async function getFollowBoard(
  phone: string,
  scope: 'governorate' | 'country',
): Promise<FollowBoard> {
  return boardSchema.parse(
    await call(getSupabase().rpc('follow_leaderboard', { p_phone: phone, p_scope: scope })),
  );
}

const followListSchema = z.object({
  items: z.array(profileCardSchema),
  more: z.boolean(),
});
export type FollowList = z.infer<typeof followListSchema>;
export type FollowListKind = 'followers' | 'following';

/** A member's «متابعين» or «بيتابعهم», 50 at a time (no phone numbers). */
export async function getMemberFollowList(
  phone: string,
  id: string,
  kind: FollowListKind,
  offset = 0,
): Promise<FollowList> {
  return followListSchema.parse(
    await call(
      getSupabase().rpc('member_follow_list', {
        p_phone: phone,
        p_target: id,
        p_kind: kind,
        p_offset: offset,
      }),
    ),
  );
}
