import type { LinkKind } from '@/lib/ads';

/**
 * Button colour of an ad's link, by platform (white text, contrast >= 4.5 on each).
 * Stores and plain sites keep the neutral chip.
 */
export const LINK_COLORS: Partial<Record<LinkKind, string>> = {
  facebook: '#1565d8',
  youtube: '#cc0000',
  instagram: '#c13584',
  tiktok: '#111111',
  whatsapp: '#0f7a5a',
  telegram: '#17749f',
  x: '#111111',
};
