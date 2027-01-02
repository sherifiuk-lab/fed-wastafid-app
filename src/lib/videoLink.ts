import { isPlayableLink, socialEmbed, youTubeTarget, type Platform } from './ads';

/** What a shared link needs to say which video it is; the rest only tells who shared it. */
const KEEP = ['v', 'list', 'story_fbid', 'fbid', 'id', 'set'];
const SITE = /(^|\.)(youtube\.com|youtu\.be|tiktok\.com|facebook\.com|fb\.watch|instagram\.com)$/;

/** The address as it is saved: https, and without what follows the member who copied it. */
export function cleanVideoLink(url: string): string | null {
  if (!isPlayableLink(url)) return null;
  const u = new URL(url.trim());
  u.protocol = 'https:';
  u.username = '';
  u.password = '';
  u.port = '';
  u.hash = '';
  for (const key of [...u.searchParams.keys()]) if (!KEEP.includes(key)) u.searchParams.delete(key);
  const clean = u.toString();
  return SITE.test(u.hostname) && clean.length <= 500 ? clean : null;
}

/** The first video link in some words, and the words without it. */
export function findVideoLink(words: string): { link: string; rest: string } | null {
  for (const m of words.matchAll(/https?:\/\/[^\s<>"'،؛]+/gi)) {
    const found = m[0].replace(/[.,!?)\]]+$/, '');
    const link = cleanVideoLink(found);
    if (link)
      return {
        link,
        rest: (words.slice(0, m.index) + words.slice(m.index + found.length))
          .replace(/[ \t]{2,}/g, ' ')
          .trim(),
      };
  }
  return null;
}

/** What another app or the phone's share list sent: `?share_text=…&share_title=…&share_url=…`. */
export interface SharedIn {
  link?: string;
  body?: string;
}

export function sharedIn(search: string): SharedIn | null {
  const q = new URLSearchParams(search);
  const [title, text, url] = ['share_title', 'share_text', 'share_url'].map((k) =>
    (q.get(k) ?? '').trim(),
  );
  const words = [text, url].filter(Boolean).join('\n') || title || '';
  if (!words) return null;
  // The words around a video are the other app's («Check out this video!»), not the member's.
  const found = findVideoLink(words);
  return found ? { link: found.link } : { body: words.slice(0, 500) };
}

export function videoSite(url: string): Platform | null {
  return youTubeTarget(url) ? 'youtube' : (socialEmbed(url)?.platform ?? siteOf(url));
}

/** A share link that was not followed yet still says whose it is. */
function siteOf(url: string): Platform | null {
  const host = /^https:\/\/([^/]+)/.exec(url)?.[1] ?? '';
  return host.endsWith('tiktok.com')
    ? 'tiktok'
    : /(facebook\.com|fb\.watch)$/.test(host)
      ? 'facebook'
      : null;
}

/** The player's address, started by the member's tap. `w`: how wide it is shown (Facebook asks). */
export function videoPlayer(url: string, w: number): string | null {
  const yt = youTubeTarget(url);
  if (yt) {
    const extra = 'playsinline=1&rel=0&autoplay=1';
    return yt.id
      ? `https://www.youtube-nocookie.com/embed/${yt.id}?${extra}${yt.list ? `&list=${yt.list}` : ''}`
      : `https://www.youtube-nocookie.com/embed/videoseries?list=${yt.list ?? ''}&${extra}`;
  }
  const embed = socialEmbed(url);
  if (!embed) return null;
  if (embed.platform === 'tiktok') return `${embed.src}&autoplay=1`;
  if (embed.platform === 'facebook')
    return `${embed.src.replace('width=560', `width=${String(Math.round(w))}`)}&autoplay=true`;
  return embed.src;
}

/** Upright videos get a tall frame. */
export function isTallLink(url: string): boolean {
  return (
    /tiktok\.com\//.test(url) ||
    /instagram\.com\//.test(url) ||
    /youtube\.com\/shorts\//.test(url) ||
    /facebook\.com\/(reels?\/|share\/r\/)/.test(url)
  );
}
