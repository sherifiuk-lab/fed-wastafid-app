import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';
import { ApiError } from './errors';

/**
 * «✨ صورة بالذكاء الاصطناعي»: Cloudflare Workers AI draws a picture for a post, or changes the
 * post's photo (functions/api/ai/image.ts). 3 a day per member, counted by the database.
 * Empty (dev, older builds): the button stays hidden.
 */
export function aiImageUrl(): string {
  return import.meta.env.VITE_AI_IMAGE_URL ?? '';
}

export const AI_PROMPT_MAX = 600;

const quotaSchema = z.object({ left: z.coerce.number(), limit: z.coerce.number() });
export type AiQuota = z.infer<typeof quotaSchema>;

export async function getAiQuota(phone: string): Promise<AiQuota> {
  return quotaSchema.parse(await call(getSupabase().rpc('ai_image_quota', { p_phone: phone })));
}

const ticketSchema = z.object({ ticket: z.string(), left: z.coerce.number() });

export interface AiPicture {
  file: File;
  /** Pictures left today after this one. */
  left: number;
}

/** A new picture from the member's words, or `base` changed as they asked. */
export async function makeAiPicture(
  phone: string,
  words: string,
  base?: Blob | null,
): Promise<AiPicture> {
  const { ticket, left } = ticketSchema.parse(
    await call(
      getSupabase().rpc('ai_image_ticket', { p_phone: phone, p_kind: base ? 'edit' : 'create' }),
    ),
  );
  const form = new FormData();
  form.append('ticket', ticket);
  form.append('prompt', words.slice(0, AI_PROMPT_MAX));
  if (base) form.append('image', base, 'photo.jpg');
  let res: Response;
  try {
    res = await fetch(aiImageUrl(), { method: 'POST', body: form });
  } catch {
    throw new ApiError('', 'network');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
    throw new ApiError(typeof body?.error === 'string' ? body.error : '');
  }
  const blob = await res.blob();
  return { file: new File([blob], 'ai-picture.jpg', { type: 'image/jpeg' }), left };
}
