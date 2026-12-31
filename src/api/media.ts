import { getSupabase } from './client';
import { ApiError } from './errors';
import { needsResolve } from '@/lib/ads';
import { stillsOf } from '@/lib/stills';

/**
 * Upload endpoint on Cloudflare (functions/api/media/upload.ts) that stores ad files in R2.
 * Empty (dev, tests): files go to the Supabase Storage `ads` bucket as before.
 */
export function mediaUploadUrl(): string {
  return import.meta.env.VITE_MEDIA_UPLOAD_URL ?? '';
}

const refusal = (status: number, error: unknown): ApiError =>
  new ApiError(typeof error === 'string' ? error : '', status === 422 ? 'refused' : 'server');

/** A member's video, or a moving picture: a few stills of it are looked at before it goes up. */
async function checkStills(path: string, file: Blob): Promise<void> {
  if (!path.startsWith('members/') || !/^video\/|^image\/gif$/.test(file.type)) return;
  const stills = await stillsOf(file).catch(() => null);
  if (!stills) return;
  const { signal, done } = timeoutSignal(LOOK_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(
      new URL(`/api/media/look?path=${encodeURIComponent(path)}`, mediaUploadUrl()).toString(),
      { method: 'POST', body: stills, headers: { 'Content-Type': 'image/jpeg' }, signal },
    );
  } catch {
    // Nobody could look: the upload goes on.
    return;
  } finally {
    done();
  }
  if (res.status !== 422) return;
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
  throw refusal(422, body?.error);
}

/** Which model checks pictures now; null when the check does not answer. */
export async function mediaGuard(): Promise<string | null> {
  if (!mediaUploadUrl()) return null;
  const res = await fetch(new URL('/api/media/look', mediaUploadUrl()).toString());
  const body = (await res.json().catch(() => null)) as { by?: unknown } | null;
  return res.ok && typeof body?.by === 'string' ? body.by : null;
}

/** Sends one file for a ticket path and returns its public address on R2. */
export async function putMediaFile(path: string, file: Blob): Promise<string> {
  await checkStills(path, file);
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
    throw refusal(res.status, body?.error);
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

/** Longer than both models together (functions/shared/guard.ts). */
const LOOK_TIMEOUT_MS = 20_000;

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
