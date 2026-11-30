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
