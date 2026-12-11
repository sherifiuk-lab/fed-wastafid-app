import { z } from 'zod';
import { call } from './call';
import { presencePingSchema } from './birthday';
import { getSupabase } from './client';

const levelSchema = z.object({
  level: z.coerce.number(),
  name: z.string(),
  emoji: z.string(),
  min_hours: z.coerce.number(),
  min_followers: z.coerce.number(),
});
export type Level = z.infer<typeof levelSchema>;

const summarySchema = z.object({
  level: levelSchema.nullable().default(null),
  next: levelSchema.nullable().default(null),
  hours: z.coerce.number(),
  app_hours: z.coerce.number(),
  ad_hours: z.coerce.number(),
  /** The same time in whole seconds (newer servers), for a clock that ticks on screen. */
  seconds: z.coerce.number().optional(),
  app_seconds: z.coerce.number().optional(),
  ad_seconds: z.coerce.number().optional(),
  followers: z.coerce.number(),
});

const levelPingSchema = z.union([
  summarySchema.extend({
    ok: z.literal(true),
    app: z.coerce.number(),
    ad: z.coerce.number(),
    app_cap: z.coerce.number(),
    ad_cap: z.coerce.number(),
    credited: z.coerce.number(),
    level_up: z.boolean().default(false),
  }),
  z.object({
    ok: z.literal(false),
    reason: z.string(),
    until: z.string().optional(),
  }),
]);
/** One ping for both counters: the level part, plus «ميلادي»'s part under `presence`. */
const pingSchema = z.intersection(
  levelPingSchema,
  z.object({
    presence: presencePingSchema.nullable().default(null),
    /** Member ids using the app now, as this member may see them (the green dot). */
    online: z.array(z.string()).default([]),
  }),
);
export type ActivityPing = z.infer<typeof pingSchema>;

/** Seconds of real use (and the part of it on ads) for «مستواك» and «ميلادي» at once; the server
 * decides what counts. */
export async function pingActivity(
  phone: string,
  device: string,
  app: number,
  ad: number,
): Promise<ActivityPing> {
  return pingSchema.parse(
    await call(
      getSupabase().rpc('activity_ping_v2', {
        p_phone: phone,
        p_device: device,
        p_app: Math.round(app),
        p_ad: Math.round(ad),
      }),
    ),
  );
}

const myLevelSchema = summarySchema.extend({
  enabled: z.boolean(),
  today: z.object({ app: z.coerce.number(), ad: z.coerce.number() }),
  app_cap: z.coerce.number(),
  ad_cap: z.coerce.number(),
  device_since: z.string().nullable().default(null),
  week: z.array(z.object({ day: z.string(), app: z.coerce.number(), ad: z.coerce.number() })),
  levels: z.array(levelSchema),
});
export type MyLevel = z.infer<typeof myLevelSchema>;

export async function getMyLevel(phone: string): Promise<MyLevel> {
  return myLevelSchema.parse(await call(getSupabase().rpc('my_level', { p_phone: phone })));
}

const adminSchema = z.object({
  settings: z.object({
    enabled: z.boolean(),
    app_cap_minutes: z.coerce.number(),
    ad_cap_minutes: z.coerce.number(),
  }),
  levels: z.array(levelSchema),
  active_today: z.coerce.number(),
  hours_today: z.coerce.number(),
  ad_hours_today: z.coerce.number(),
  top: z.array(
    z.object({
      phone: z.string(),
      name: z.string(),
      governorate: z.string(),
      hours: z.coerce.number(),
      app_hours: z.coerce.number(),
      ad_hours: z.coerce.number(),
      capped_days: z.coerce.number(),
      days: z.coerce.number(),
      level: levelSchema.nullable().default(null),
    }),
  ),
});
export type AdminLevels = z.infer<typeof adminSchema>;

export async function getAdminLevels(): Promise<AdminLevels> {
  return adminSchema.parse(await call(getSupabase().rpc('admin_levels')));
}

export async function saveLevel(l: Level): Promise<void> {
  await call(
    getSupabase().rpc('admin_save_level', {
      p_level: l.level,
      p_name: l.name,
      p_emoji: l.emoji,
      p_min_hours: l.min_hours,
      p_min_followers: l.min_followers,
    }),
  );
}

export async function deleteLevel(level: number): Promise<void> {
  await call(getSupabase().rpc('admin_delete_level', { p_level: level }));
}

export async function saveLevelSettings(s: AdminLevels['settings']): Promise<void> {
  await call(
    getSupabase().rpc('admin_level_settings', {
      p_enabled: s.enabled,
      p_app_cap_minutes: s.app_cap_minutes,
      p_ad_cap_minutes: s.ad_cap_minutes,
    }),
  );
}

export async function resetLevelDevice(phone: string): Promise<void> {
  await call(getSupabase().rpc('admin_reset_level_device', { p_phone: phone }));
}
