import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';

/** app = the Android/iPhone app, pwa = the site installed on the phone, web = a browser. */
export const DEVICE_KINDS = ['app', 'pwa', 'web'] as const;
const kindSchema = z.enum(DEVICE_KINDS);
export type DeviceKind = z.infer<typeof kindSchema>;

const countSchema = z.object({ members: z.coerce.number(), visitors: z.coerce.number() });
const usageSchema = z.object({
  members: z.coerce.number(),
  kinds: z.object({ app: countSchema, pwa: countSchema, web: countSchema }),
  total: z.coerce.number(),
  rows: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      phone: z.string(),
      governorate: z.string(),
      uses: z.array(z.object({ kind: kindSchema, last_at: z.string(), app: z.string() })),
    }),
  ),
});
export type AppUsage = z.infer<typeof usageSchema>;

/** Who used what in the last 30 days: counts, and a page of members (one kind, or all). */
export async function getAppUsage(o: {
  kind: DeviceKind | '';
  search: string;
  offset: number;
  limit: number;
}): Promise<AppUsage> {
  return usageSchema.parse(
    await call(
      getSupabase().rpc('admin_app_usage', {
        p_kind: o.kind,
        p_search: o.search,
        p_offset: o.offset,
        p_limit: o.limit,
      }),
    ),
  );
}

const twoDevicesSchema = z.array(
  z.object({
    phone: z.string(),
    name: z.string(),
    governorate: z.string(),
    /** Nothing was counted since the other device was opened. */
    stopped: z.boolean(),
    counted_at: z.string().nullable(),
    bound_kind: kindSchema.nullable(),
    other_kind: kindSchema,
    other_at: z.string(),
    until: z.string(),
  }),
);
export type TwoDevices = z.infer<typeof twoDevicesSchema>[number];

/** Members whose time is bound to one device and who opened another one; stopped ones first. */
export async function getTwoDevices(): Promise<TwoDevices[]> {
  return twoDevicesSchema.parse(await call(getSupabase().rpc('admin_two_devices')));
}
