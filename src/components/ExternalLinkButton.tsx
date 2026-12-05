import { useTranslation } from 'react-i18next';
import { LINK_COLORS } from '@/features/home/linkColors';
import { linkKind } from '@/lib/ads';

/** A link button coloured by its platform (Facebook blue, YouTube red, ...). */
export function ExternalLinkButton({ url, compact = false }: { url: string; compact?: boolean }) {
  const { t } = useTranslation();
  const kind = linkKind(url);
  const color = LINK_COLORS[kind];
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      style={color ? { backgroundColor: color } : undefined}
      className={`inline-flex items-center rounded-pill font-semibold whitespace-nowrap ${
        compact ? 'h-8 px-3 text-xs' : 'h-9 px-4 text-sm'
      } ${color ? 'text-white' : 'bg-chip hover:bg-chip-hover'}`}
    >
      {t(`home.ads.link.${kind}`)}
    </a>
  );
}
