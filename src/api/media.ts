import { ApiError } from './errors';

/**
 * Upload endpoint on Cloudflare (functions/api/media/upload.ts) that stores ad files in R2.
 * Empty (dev, tests): files go to the Supabase Storage `ads` bucket as before.
 */
export function mediaUploadUrl(): string {
  return import.meta.env.VITE_MEDIA_UPLOAD_URL ?? '';
}

/** Sends one file for a ticket path and returns its public address on R2. */
export async function putMediaFile(path: string, file: Blob): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${mediaUploadUrl()}?path=${encodeURIComponent(path)}`, {
      method: 'PUT',
      body: file,
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
    });
  } catch {
    throw new ApiError('', 'network');
  }
  const body = (await res.json().catch(() => null)) as { url?: unknown; error?: unknown } | null;
  if (!res.ok || typeof body?.url !== 'string') {
    throw new ApiError(typeof body?.error === 'string' ? body.error : '');
  }
  return body.url;
}
