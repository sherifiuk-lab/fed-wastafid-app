/**
 * What an ad's address is and how to show it:
 *   image / video  → a file (uploaded, or an address ending in .jpg/.mp4 …)
 *   youtube        → YouTube player (videos, shorts, live, playlists and mixes)
 *   embed          → Facebook, TikTok or Instagram player
 *   link           → a social page that can't be played here: a card that opens it
 */
export type AdKind = 'image' | 'video' | 'youtube' | 'embed' | 'link';

export type Platform = 'youtube' | 'facebook' | 'tiktok' | 'instagram';

function parse(url: string): URL | null {
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u : null;
  } catch {
    return null;
  }
}

const host = (u: URL) => u.hostname.toLowerCase();
const onSite = (u: URL, re: RegExp) => re.test(host(u));

const YT_HOST = /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)$/;
const FB_HOST = /(^|\.)(facebook\.com|fb\.com|fb\.watch)$/;
const TT_HOST = /(^|\.)tiktok\.com$/;
const IG_HOST = /(^|\.)(instagram\.com|instagr\.am)$/;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export interface YouTubeTarget {
  /** One video (also the first video of a "mix"). */
  id: string | null;
  /** A playlist. */
  list: string | null;
}

/** Any YouTube address: watch, youtu.be, shorts, live, embed, playlist, mix. */
export function youTubeTarget(url: string): YouTubeTarget | null {
  const u = parse(url);
  if (!u || !onSite(u, YT_HOST)) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  let id: string | null = null;
  if (host(u).endsWith('youtu.be')) id = parts[0] ?? null;
  else if (parts[0] === 'watch') id = u.searchParams.get('v');
  else if (['shorts', 'embed', 'live', 'v', 'e'].includes(parts[0] ?? '')) id = parts[1] ?? null;
  if (id && !VIDEO_ID.test(id)) id = null;
  const rawList = u.searchParams.get('list');
  const list = rawList && /^[A-Za-z0-9_-]{2,64}$/.test(rawList) ? rawList : null;
  // A "mix" (RD + video id) can't be embedded as a list: play its first video.
  if (!id && list && /^RD[A-Za-z0-9_-]{11}$/.test(list)) id = list.slice(2);
  if (!id && !list) return null;
  return { id, list: list && !list.startsWith('RD') ? list : null };
}

export function youTubeId(url: string): string | null {
  return youTubeTarget(url)?.id ?? null;
}

/** YouTube player address (the page's origin is added by the caller when it listens to events). */
export function youTubeEmbedSrc(url: string, extra = ''): string | null {
  const yt = youTubeTarget(url);
  if (!yt) return null;
  const params = `enablejsapi=1&playsinline=1&rel=0${extra}`;
  if (yt.id) {
    const list = yt.list ? `&list=${yt.list}` : '';
    return `https://www.youtube-nocookie.com/embed/${yt.id}?${params}${list}`;
  }
  return `https://www.youtube-nocookie.com/embed/videoseries?list=${yt.list ?? ''}&${params}`;
}

/** Still picture of a YouTube video, for places that don't load the player. */
export function youTubeThumb(url: string): string | null {
  const id = youTubeId(url);
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
}

function tikTokId(u: URL): string | null {
  if (!onSite(u, TT_HOST)) return null;
  return /\/(?:video|v|photo|embed\/v2|embed|player\/v1)\/(\d{8,25})/.exec(u.pathname)?.[1] ?? null;
}

const FB_VIDEO_PATH = /\/(videos|reel|reels|watch|share\/v|share\/r)(\/|$|\?)/;
const FB_POST_PATH = /\/(posts|permalink|photo|photos|story\.php|share\/p|share)(\/|\.|$)/;

export interface SocialEmbed {
  platform: Exclude<Platform, 'youtube'>;
  src: string;
}

/** Facebook, TikTok and Instagram players (their official embed pages). */
export function socialEmbed(url: string): SocialEmbed | null {
  const u = parse(url);
  if (!u) return null;
  if (onSite(u, TT_HOST)) {
    const id = tikTokId(u);
    return id
      ? {
          platform: 'tiktok',
          src: `https://www.tiktok.com/player/v1/${id}?music_info=1&description=1&rel=0`,
        }
      : null;
  }
  if (onSite(u, FB_HOST)) {
    const parts = u.pathname.split('/').filter(Boolean);
    if (!parts.length && !u.search) return null;
    const href = host(u).endsWith('fb.watch')
      ? `https://fb.watch${u.pathname}`
      : `https://www.facebook.com${u.pathname}${u.search}`;
    const video = host(u).endsWith('fb.watch') || FB_VIDEO_PATH.test(`${u.pathname}${u.search}`);
    if (!video && !FB_POST_PATH.test(u.pathname)) return null; // a page, not one post
    return {
      platform: 'facebook',
      src: `https://www.facebook.com/plugins/${video ? 'video' : 'post'}.php?href=${encodeURIComponent(href)}&show_text=${video ? 'false' : 'true'}&width=560`,
    };
  }
  if (onSite(u, IG_HOST)) {
    const m = /^\/(?:[^/]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/.exec(u.pathname);
    if (!m?.[2]) return null;
    const type = m[1] === 'reels' ? 'reel' : (m[1] ?? 'p');
    return { platform: 'instagram', src: `https://www.instagram.com/${type}/${m[2]}/embed/` };
  }
  return null;
}

/**
 * Share links that only say where the video is after a redirect (vm.tiktok.com/…,
 * facebook.com/share/…, fb.watch/…). The upload endpoint follows them when the ad is saved.
 */
export function needsResolve(url: string): boolean {
  const u = parse(url);
  if (!u) return false;
  if (onSite(u, TT_HOST)) return !tikTokId(u);
  if (onSite(u, FB_HOST)) return host(u).endsWith('fb.watch') || /^\/share\//.test(u.pathname);
  return false;
}

/** A social network page (played inline when we can, a card that opens it otherwise). */
export function socialPlatform(url: string): Platform | 'other' | null {
  const u = parse(url);
  if (!u) return null;
  if (onSite(u, YT_HOST)) return 'youtube';
  if (onSite(u, FB_HOST)) return 'facebook';
  if (onSite(u, TT_HOST)) return 'tiktok';
  if (onSite(u, IG_HOST)) return 'instagram';
  if (onSite(u, /(^|\.)(x\.com|twitter\.com|threads\.net|snapchat\.com)$/)) return 'other';
  return null;
}

/** The address can be shown as an ad: a file, or a video on one of the supported sites. */
export function isPlayableLink(url: string): boolean {
  return Boolean(youTubeTarget(url) || socialEmbed(url) || needsResolve(url));
}

const VIDEO_EXT = /\.(mp4|webm|mov|m4v|ogv|ogg|3gp|mkv)(\?|#|$)/i;

export function adKind(ad: { url: string; mediaType: string }): AdKind {
  if (youTubeTarget(ad.url)) return 'youtube';
  if (socialEmbed(ad.url)) return 'embed';
  if (socialPlatform(ad.url)) return 'link';
  if (ad.mediaType === 'video' || VIDEO_EXT.test(ad.url)) return 'video';
  return 'image';
}

export type LinkKind =
  'facebook' | 'youtube' | 'instagram' | 'tiktok' | 'whatsapp' | 'telegram' | 'x' | 'store' | 'web';

/** Which label to show on an ad's external-link button. */
export function linkKind(url: string): LinkKind {
  let hostname = '';
  try {
    hostname = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return 'web';
  }
  const is = (re: RegExp) => re.test(hostname);
  if (is(/(^|\.)(facebook\.com|fb\.com|fb\.me|fb\.watch)$/)) return 'facebook';
  if (is(/(^|\.)(youtube\.com|youtu\.be)$/)) return 'youtube';
  if (is(/(^|\.)(instagram\.com|instagr\.am)$/)) return 'instagram';
  if (is(/(^|\.)tiktok\.com$/)) return 'tiktok';
  if (is(/(^|\.)(wa\.me|whatsapp\.com)$/)) return 'whatsapp';
  if (is(/(^|\.)(t\.me|telegram\.me)$/)) return 'telegram';
  if (is(/(^|\.)(x\.com|twitter\.com)$/)) return 'x';
  if (
    is(/amazon|noon|jumia|shopify|salla|zid|aliexpress|temu|ebay|btech|store|shop|market/) ||
    /\/(shop|store|product|products|cart)\b/i.test(url)
  ) {
    return 'store';
  }
  return 'web';
}

/** Only http(s) links are opened. */
export function safeLink(url: string | null | undefined): string | null {
  const value = (url ?? '').trim();
  return /^https?:\/\//i.test(value) ? value : null;
}

/** Where tapping a video ad's "open" button goes: the ad's own link, else the video page. */
export function adTarget(ad: { url: string; link: string; mediaType: string }): string | null {
  const kind = adKind(ad);
  const own = safeLink(ad.link);
  if (kind === 'youtube' || kind === 'embed' || kind === 'link') return own ?? safeLink(ad.url);
  return own;
}
