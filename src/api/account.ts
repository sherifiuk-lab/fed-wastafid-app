import { z } from 'zod';
import { getSupabase } from './client';
import { call } from './call';
import { ApiError } from './errors';
import { storeTicketFile } from './media';

/** Returned by register_account / login_account / claim_pin (`_account_payload`). */
const accountSchema = z.object({
  token: z.string().min(1),
  name: z.string(),
  phone: z.string(),
  points: z.coerce.number(),
  invited_by: z.string().nullish(),
  avatar: z.string().nullish(),
  governorate: z.string().nullish(),
  registered_at: z.string().nullish(),
});

export interface Account {
  token: string;
  name: string;
  phone: string;
  points: number;
  invitedBy: string | null;
  avatar: string;
  governorate: string;
  registeredAt: string | null;
}

function toAccount(raw: unknown): Account {
  const failure = z.object({ error: z.string() }).safeParse(raw);
  if (failure.success) throw new ApiError(failure.data.error);
  const a = accountSchema.parse(raw);
  return {
    token: a.token,
    name: a.name,
    phone: a.phone,
    points: a.points,
    invitedBy: a.invited_by ?? null,
    avatar: a.avatar ?? '',
    governorate: a.governorate ?? '',
    registeredAt: a.registered_at ?? null,
  };
}

const statusSchema = z.object({ exists: z.boolean(), has_pin: z.boolean() });

export async function accountStatus(phone: string) {
  const data = await call(getSupabase().rpc('account_status', { p_phone: phone }));
  const s = statusSchema.parse(data);
  return { exists: s.exists, hasPin: s.has_pin };
}

export interface RegisterInput {
  name: string;
  phone: string;
  pin: string;
  invitedBy: string | null;
  refPhone: string | null;
}

export async function registerAccount(input: RegisterInput): Promise<Account> {
  const ref = input.refPhone && input.refPhone !== input.phone ? input.refPhone : undefined;
  const data = await call(
    getSupabase().rpc('register_account', {
      p_name: input.name,
      p_phone: input.phone,
      p_invited_by: input.invitedBy ?? '',
      p_pin: input.pin,
      ...(ref ? { p_ref_phone: ref } : {}),
    }),
  );
  return toAccount(data);
}

/** Wrong PIN, lock-out and ban come back as `{error}` so the attempt counter is saved. */
export async function loginAccount(phone: string, pin: string): Promise<Account> {
  return toAccount(await call(getSupabase().rpc('login_account', { p_phone: phone, p_pin: pin })));
}

/** Legacy accounts without a PIN set one once. */
export async function claimPin(phone: string, pin: string): Promise<Account> {
  return toAccount(await call(getSupabase().rpc('claim_pin', { p_phone: phone, p_pin: pin })));
}

export async function changePin(phone: string, oldPin: string, newPin: string): Promise<void> {
  await call(getSupabase().rpc('change_pin', { p_phone: phone, p_old: oldPin, p_new: newPin }));
}

/** Deletes the signed-in member's account and data for good (PIN asked again). */
export async function deleteMyAccount(phone: string, pin: string): Promise<void> {
  const raw = await call(getSupabase().rpc('delete_my_account', { p_phone: phone, p_pin: pin }));
  const failure = z.object({ error: z.string() }).safeParse(raw);
  if (failure.success) throw new ApiError(failure.data.error);
}

export async function logoutSession(): Promise<void> {
  await call(getSupabase().rpc('logout_session'));
}

export async function updateMyProfile(phone: string, name: string, governorate: string) {
  await call(
    getSupabase().rpc('update_my_profile', {
      p_phone: phone,
      p_name: name,
      p_governorate: governorate,
    }),
  );
}

const profileExtrasSchema = z.object({
  contact_whatsapp: z.string().default(''),
  hide_phone: z.boolean().default(false),
  links: z.array(z.string()).default([]),
  /** «أظهر إني أونلاين»: others see the green dot (and this member sees theirs). */
  show_online: z.boolean().default(true),
});
export type ProfileExtras = z.infer<typeof profileExtrasSchema>;

/** The extra WhatsApp number, up to 4 links and the hidden-number choice. */
export async function getMyProfile(phone: string): Promise<ProfileExtras> {
  return profileExtrasSchema.parse(await call(getSupabase().rpc('my_profile', { p_phone: phone })));
}

/** Name, governorate and the extras in one go. */
export async function saveMyProfile(
  phone: string,
  v: { name: string; governorate: string } & Omit<ProfileExtras, 'show_online'>,
) {
  await call(
    getSupabase().rpc('update_my_profile_v2', {
      p_phone: phone,
      p_name: v.name,
      p_governorate: v.governorate,
      p_contact_whatsapp: v.contact_whatsapp,
      p_hide_phone: v.hide_phone,
      p_links: v.links,
    }),
  );
}

/** «أظهر إني أونلاين» on or off (saved at once). */
export async function setShowOnline(phone: string, on: boolean): Promise<void> {
  await call(getSupabase().rpc('set_show_online', { p_phone: phone, p_on: on }));
}

/** Saves the list thumbnail and its big copy together ('' and '' removes the photo). */
export async function setMyAvatar(phone: string, dataUrl: string, bigDataUrl = ''): Promise<void> {
  await call(
    getSupabase().rpc('set_my_avatar_v2', {
      p_phone: phone,
      p_avatar: dataUrl,
      p_avatar_hd: bigDataUrl,
    }),
  );
}

/** A one-time path for a profile photo file (WebP or JPEG), uploaded at once; its address. */
export async function uploadAvatarFile(
  phone: string,
  file: Blob,
  ext: 'webp' | 'jpg',
): Promise<string> {
  const path = await call(
    getSupabase().rpc('request_avatar_upload', { p_phone: phone, p_ext: ext }),
  );
  if (!path) throw new ApiError('upload-ticket-missing');
  return storeTicketFile(path, file);
}

/** Saves my photo as two uploaded files (thumbnail, big copy); '' removes it. */
export async function setMyAvatarFiles(phone: string, url: string, hdUrl = ''): Promise<void> {
  await call(
    getSupabase().rpc('set_my_avatar_v3', { p_phone: phone, p_url: url, p_url_hd: hdUrl }),
  );
}

/** My photo while it is still base64 text (from before photos were files); null after. */
export async function getMyPhotoData(
  phone: string,
): Promise<{ small: string; big: string } | null> {
  return z
    .object({ small: z.string(), big: z.string() })
    .nullable()
    .catch(null)
    .parse(await call(getSupabase().rpc('my_photo_data', { p_phone: phone })));
}

/** True when my photo predates the sharp copy (only a blurry 128px thumbnail is kept). */
export async function getMyPhotoIsOld(phone: string): Promise<boolean> {
  return z
    .boolean()
    .catch(false)
    .parse(await call(getSupabase().rpc('my_photo_is_old', { p_phone: phone })));
}

export async function setMyArea(phone: string, area: string): Promise<void> {
  await call(getSupabase().rpc('set_my_area', { p_phone: phone, p_area: area }));
}

export async function getMyPoints(phone: string): Promise<number> {
  const data = await call(getSupabase().rpc('get_my_points', { p_phone: phone }));
  return z.number().catch(0).parse(data);
}

const treeSchema = z.array(
  z.object({
    name: z.string(),
    phone: z.string(),
    avatar: z.string().default(''),
    registered: z.boolean(),
    at: z.string().nullish(),
    birthday: z.boolean().default(false),
    id: z.string().optional(),
    following: z.boolean().default(false),
    follows_me: z.boolean().default(false),
  }),
);
export type TreeMember = z.infer<typeof treeSchema>[number];

export async function getMyTree(phone: string): Promise<TreeMember[]> {
  return treeSchema.parse((await call(getSupabase().rpc('my_tree', { p_phone: phone }))) ?? []);
}

export interface PublicSettings {
  adminPhone: string;
  publicUrl: string;
  /** Points a member gets on their first registration (admin setting). */
  welcomePoints: number;
}

/** `settings` is publicly readable (RLS). */
export async function getPublicSettings(): Promise<PublicSettings> {
  const rows = await call(
    getSupabase()
      .from('settings')
      .select('key, value')
      .in('key', ['admin_phone', 'public_url', 'welcome_points']),
  );
  const raw = (key: string) => (rows ?? []).find((r) => r.key === key)?.value;
  const read = (key: string) => {
    const value = raw(key);
    return typeof value === 'string' ? value : '';
  };
  const welcome = Number(raw('welcome_points'));
  return {
    adminPhone: read('admin_phone'),
    publicUrl: read('public_url'),
    // Older databases don't have it: the old single starting point.
    welcomePoints: Number.isFinite(welcome) && welcome > 0 ? Math.floor(welcome) : 1,
  };
}
