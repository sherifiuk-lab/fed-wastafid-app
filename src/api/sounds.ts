import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';
import { ApiError } from './errors';
import { mediaUploadUrl, storeTicketFile } from './media';

/** «🎵 أضف صوت»: the sounds a member may put on a video before it is published. */

export const SOUND_CATEGORIES = ['dua', 'tawasheeh', 'music', 'arabic', 'foreign'] as const;
export type SoundCategory = (typeof SOUND_CATEGORIES)[number];

const soundSchema = z.object({
  id: z.string(),
  title: z.string(),
  artist: z.string().default(''),
  category: z.enum(SOUND_CATEGORIES),
  url: z.string(),
  duration_ms: z.coerce.number(),
  /** Where it came from and its licence. */
  credit: z.string().default(''),
});
export type Sound = z.infer<typeof soundSchema>;

const adminSchema = soundSchema.extend({
  hidden: z.boolean(),
  /** Came with the app: it can be hidden, not deleted. */
  builtin: z.boolean(),
});
export type AdminSound = z.infer<typeof adminSchema>;

/**
 * The line under a published video that says whose sound it has. A Creative Commons licence asks for
 * exactly that; any other note of the admin's stays in the app.
 */
export const soundLine = (s: Sound): string =>
  `🎵 ${/\bCC BY\b/.test(s.credit) ? s.credit : [s.title, s.artist].filter(Boolean).join(' – ')}`.slice(
    0,
    100,
  );

export async function getSounds(): Promise<Sound[]> {
  return z.array(soundSchema).parse(await call(getSupabase().rpc('sounds_list')));
}

/**
 * Where to read a sound's bytes: a file in the bucket is read through the site, which allows other
 * origins (the Android/iOS app); mixing it into a video needs that.
 */
export function soundFile(url: string): string {
  const path = /\/(admin\/[0-9a-f-]{36}\.[a-z0-9]{2,4})$/.exec(url)?.[1];
  return path && mediaUploadUrl()
    ? new URL(`/api/media/file?path=${path}`, mediaUploadUrl()).toString()
    : url;
}

export async function loadSound(url: string): Promise<ArrayBuffer> {
  let res: Response;
  try {
    res = await fetch(soundFile(url));
  } catch {
    throw new ApiError('', 'network');
  }
  if (!res.ok) throw new ApiError('', 'network');
  return res.arrayBuffer();
}

export async function getAdminSounds(): Promise<AdminSound[]> {
  return z.array(adminSchema).parse(await call(getSupabase().rpc('admin_sounds')));
}

export interface NewSound {
  file: File;
  title: string;
  artist: string;
  category: SoundCategory;
  durationMs: number;
  credit: string;
}

export async function addSound(s: NewSound): Promise<void> {
  const ext = /\.m4a$/i.test(s.file.name) || s.file.type.includes('mp4') ? 'm4a' : 'mp3';
  const path = await call(getSupabase().rpc('admin_request_sound', { p_ext: ext }));
  if (!path) throw new ApiError('upload-ticket-missing');
  const type = ext === 'm4a' ? 'audio/mp4' : 'audio/mpeg';
  const url = await storeTicketFile(path, new Blob([s.file], { type }));
  await call(
    getSupabase().rpc('admin_add_sound', {
      p_title: s.title,
      p_artist: s.artist,
      p_category: s.category,
      p_url: url,
      p_duration_ms: Math.round(s.durationMs),
      p_credit: s.credit,
    }),
  );
}

export async function hideSound(id: string, hide: boolean): Promise<void> {
  await call(getSupabase().rpc('admin_hide_sound', { p_sound: id, p_hide: hide }));
}

export async function deleteSound(id: string): Promise<void> {
  await call(getSupabase().rpc('admin_delete_sound', { p_sound: id }));
}
