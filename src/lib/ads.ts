export type AdKind = 'image' | 'video' | 'youtube';

const YOUTUBE_RE =
  /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;

export function youTubeId(url: string): string | null {
  return YOUTUBE_RE.exec(url)?.[1] ?? null;
}

export function adKind(ad: { url: string; mediaType: string }): AdKind {
  if (youTubeId(ad.url)) return 'youtube';
  if (ad.mediaType === 'video' || /\.(mp4|webm|mov|m4v|ogv|ogg|3gp)(\?|#|$)/i.test(ad.url))
    return 'video';
  return 'image';
}

export type LinkKind =
  'facebook' | 'youtube' | 'instagram' | 'tiktok' | 'whatsapp' | 'telegram' | 'x' | 'store' | 'web';

/** Which label to show on an ad's external-link button. */
export function linkKind(url: string): LinkKind {
  let host = '';
  try {
    host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return 'web';
  }
  const is = (re: RegExp) => re.test(host);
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
