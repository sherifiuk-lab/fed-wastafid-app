import type { TFunction } from 'i18next';
import type { Ad } from '@/api/home';
import { buildPersonalLink } from '@/lib/links';

const MAX_DESC = 180;

/**
 * WhatsApp message for an ad (title, short description, personal link with &ad=)
 * or, without an ad, the plain invite. Same shape as the current app's messages.
 */
export function buildShareText(t: TFunction, base: string, phone: string, ad: Ad | null): string {
  if (!ad) return t('home.share.invite', { url: buildPersonalLink(base, phone) });
  return buildAdShareText(t, base, phone, ad);
}

/** The same message for anything shaped like an ad (id, title, description). */
export function buildAdShareText(
  t: TFunction,
  base: string,
  phone: string,
  ad: { id: string; title: string; description: string },
): string {
  const desc = ad.description.trim();
  const short = desc.length > MAX_DESC ? `${desc.slice(0, MAX_DESC)}…` : desc;
  return t('home.share.ad', {
    title: ad.title.trim() || t('home.share.untitled'),
    desc: short ? `${short}\n` : '',
    url: buildPersonalLink(base, phone, ad.id),
  });
}
