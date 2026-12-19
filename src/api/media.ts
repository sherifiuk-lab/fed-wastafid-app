import { getSupabase } from './client';
import { ApiError } from './errors';
import { needsResolve } from '@/lib/ads';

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

/**
 * Stores a member's file under a one-time ticket path: R2 through the upload endpoint, or the
 * Supabase Storage `ads` bucket when none is set (dev, tests). Gives back its public address.
 */
export async function storeTicketFile(path: string, file: Blob): Promise<string> {
  if (mediaUploadUrl()) return putMediaFile(path, file);
  const supabase = getSupabase();
  const { error } = await supabase.storage.from('ads').upload(path, file, {
    contentType: file.type || 'application/octet-stream',
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) throw new ApiError(error.message);
  return supabase.storage.from('ads').getPublicUrl(path).data.publicUrl;
}

/**
 * Follows a TikTok/Facebook share link (vm.tiktok.com/…, facebook.com/share/…) to the video's
 * real address with the endpoint next to the upload one (functions/api/link/resolve.ts).
 * Gives back the address unchanged when it doesn't need it or the site doesn't answer.
 */
export async function resolveAdLink(url: string, timeoutMs = RESOLVE_TIMEOUT_MS): Promise<string> {
  const upload = mediaUploadUrl();
  if (!upload || !needsResolve(url)) return url;
  const { signal, done } = timeoutSignal(timeoutMs);
  try {
    const endpoint = new URL('/api/link/resolve', upload);
    endpoint.searchParams.set('url', url);
    const res = await fetch(endpoint.toString(), { signal });
    const body = (await res.json().catch(() => null)) as { url?: unknown } | null;
    return res.ok && typeof body?.url === 'string' && /^https:\/\//.test(body.url) ? body.url : url;
  } catch {
    return url;
  } finally {
    done();
  }
}

/** A slow resolve (Facebook without a cached answer) must not hold the ads back. */
export const RESOLVE_TIMEOUT_MS = 2500;

/** AbortSignal.timeout() where the browser has it (Chrome 103+, Safari 16+), a timer otherwise. */
function timeoutSignal(ms: number): { signal: AbortSignal; done: () => void } {
  if (typeof AbortSignal.timeout === 'function') {
    return { signal: AbortSignal.timeout(ms), done: () => undefined };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => {
    ctrl.abort();
  }, ms);
  return {
    signal: ctrl.signal,
    done: () => {
      clearTimeout(timer);
    },
  };
}
