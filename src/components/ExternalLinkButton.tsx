import { useTranslation } from 'react-i18next';
import { LINK_COLORS } from '@/features/home/linkColors';
import { linkKind } from '@/lib/ads';

/** A link button coloured by its platform (Facebook blue, YouTube red, ...). */
export function ExternalLinkButton({ url }: { url: string }) {
  const { t } = useTranslation();
  const kind = linkKind(url);
  const color = LINK_COLORS[kind];
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      style={color ? { backgroundColor: color } : undefined}
      className={`inline-flex h-9 items-center rounded-pill px-4 text-sm font-semibold whitespace-nowrap ${
        color ? 'text-white' : 'bg-chip hover:bg-chip-hover'
      }`}
    >
      {t(`home.ads.link.${kind}`)}
    </a>
  );
}
