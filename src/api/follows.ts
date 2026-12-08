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
  source: z.enum(['tree', 'contact']).optional(),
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
