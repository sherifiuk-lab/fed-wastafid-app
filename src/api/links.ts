import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { cleanVideoLink, videoSite } from '@/lib/videoLink';
import { needsResolve } from '@/lib/ads';
import { mediaUploadUrl } from './media';

const infoSchema = z.object({
  url: z.string(),
  title: z.string().default(''),
  by: z.string().default(''),
  thumb: z.string().default(''),
  playable: z.boolean().default(true),
});
export type LinkInfo = z.infer<typeof infoSchema>;

/** The site's answer about a shared video (functions/api/link/info.ts); null when it does not answer. */
async function getLinkInfo(link: string, signal: AbortSignal): Promise<LinkInfo | null> {
  const endpoint = new URL('/api/link/info', mediaUploadUrl() || window.location.origin);
  endpoint.searchParams.set('url', link);
  const res = await fetch(endpoint.toString(), { signal });
  const info = infoSchema.safeParse(await res.json().catch(() => null));
  if (!res.ok || !info.success) return null;
  return { ...info.data, url: cleanVideoLink(info.data.url) ?? link };
}

/** Facebook and Instagram tell no names: only their share links need to be followed. */
export function useLinkInfo(link: string, on = true) {
  const site = videoSite(link);
  return useQuery({
    queryKey: ['link-info', link],
    queryFn: ({ signal }) => getLinkInfo(link, signal),
    enabled: on && (site === 'tiktok' || site === 'youtube' || needsResolve(link)),
    staleTime: 60 * 60_000,
    retry: 1,
  });
}
