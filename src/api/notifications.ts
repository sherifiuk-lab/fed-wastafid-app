import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';

const listSchema = z.object({
  unread: z.coerce.number(),
  items: z.array(
    z.object({
      id: z.string(),
      kind: z.string(),
      title: z.string(),
      body: z.string(),
      data: z.record(z.string(), z.unknown()).nullish(),
      created_at: z.string(),
      read: z.boolean(),
      category: z.string().default('system'),
      actor: z
        .object({
          id: z.string(),
          name: z.string(),
          avatar: z.string().default(''),
          governorate: z.string().default(''),
          following: z.boolean(),
          follows_me: z.boolean(),
        })
        .nullish(),
    }),
  ),
});

export type NotificationsPage = z.infer<typeof listSchema>;
export type MemberNotification = NotificationsPage['items'][number];

export async function getMyNotifications(phone: string): Promise<NotificationsPage> {
  return listSchema.parse(
    await call(getSupabase().rpc('my_notifications', { p_phone: phone, p_limit: 100 })),
  );
}

export async function markNotificationsRead(phone: string, ids?: string[]): Promise<number> {
  return Number(
    await call(
      getSupabase().rpc('mark_notifications_read', {
        p_phone: phone,
        ...(ids ? { p_ids: ids } : {}),
      }),
    ),
  );
}

export async function registerPushToken(
  phone: string,
  token: string,
  platform: 'android' | 'ios' | 'web',
) {
  await call(
    getSupabase().rpc('register_push_token', {
      p_phone: phone,
      p_token: token,
      p_platform: platform,
    }),
  );
}

export async function unregisterPushToken(token: string) {
  await call(getSupabase().rpc('unregister_push_token', { p_token: token }));
}

/** What browsers ask with; null: the admin has not set notifications on the site up yet. */
export async function getWebPushKey(): Promise<string | null> {
  return z
    .string()
    .nullable()
    .parse(await call(getSupabase().rpc('web_push_key')));
}

/** A notification on the phone was tapped (counted for the admin). */
export async function pushOpened(phone: string, id: string): Promise<void> {
  await call(getSupabase().rpc('push_opened', { p_phone: phone, p_id: id }));
}

const prefsSchema = z.object({
  muted: z.array(z.string()).default([]),
  quiet_on: z.boolean(),
  quiet_from: z.coerce.number(),
  quiet_to: z.coerce.number(),
  /** When the day's one message goes out (Cairo). */
  digest_hour: z.coerce.number().default(19),
});
export type NotificationPrefs = z.infer<typeof prefsSchema>;

export async function getNotificationPrefs(phone: string): Promise<NotificationPrefs> {
  return prefsSchema.parse(
    await call(getSupabase().rpc('my_notification_prefs', { p_phone: phone })),
  );
}

/** Which kinds reach the phone, and quiet hours (minutes after midnight, Cairo time). */
export async function setNotificationPrefs(
  phone: string,
  prefs: NotificationPrefs,
): Promise<NotificationPrefs> {
  return prefsSchema.parse(
    await call(
      getSupabase().rpc('set_notification_prefs', {
        p_phone: phone,
        p_muted: prefs.muted,
        p_quiet_on: prefs.quiet_on,
        p_quiet_from: prefs.quiet_from,
        p_quiet_to: prefs.quiet_to,
      }),
    ),
  );
}
