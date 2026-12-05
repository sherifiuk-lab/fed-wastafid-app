import { useTranslation } from 'react-i18next';

/**
 * «كروكي»: the shapes the ad frame takes. The home page shows ads in a 16:9 frame, so wide and
 * square pictures/videos fit; an upright video does not (and is refused).
 */
export function AdShapeGuide() {
  const { t } = useTranslation();
  const frame = 'fill-chip stroke-ink';
  return (
    <figure className="flex flex-col gap-2 rounded-chip bg-chip p-3">
      <figcaption className="text-sm font-bold">{t('advertiser.shape.title')}</figcaption>
      <svg
        viewBox="0 0 300 96"
        role="img"
        aria-label={t('advertiser.shape.alt')}
        className="w-full max-w-sm self-center"
      >
        {/* Wide: the best */}
        <rect x="6" y="14" width="112" height="63" rx="6" className={frame} strokeWidth="2" />
        <path d="M54 34l22 12-22 12z" className="fill-ink" />
        <text x="62" y="92" textAnchor="middle" fontSize="11" fontWeight="700" className="fill-ink">
          {t('advertiser.shape.wide')}
        </text>
        {/* Square: fits with side bars */}
        <rect x="136" y="14" width="63" height="63" rx="6" className={frame} strokeWidth="2" />
        <path d="M159 34l18 12-18 12z" className="fill-ink" />
        <text
          x="168"
          y="92"
          textAnchor="middle"
          fontSize="11"
          fontWeight="700"
          className="fill-ink"
        >
          {t('advertiser.shape.square')}
        </text>
        {/* Upright: refused */}
        <rect
          x="226"
          y="4"
          width="40"
          height="72"
          rx="6"
          className="fill-chip stroke-danger"
          strokeWidth="2"
          strokeDasharray="4 3"
        />
        <path d="M230 8l32 64M262 8l-32 64" className="stroke-danger" strokeWidth="3" />
        <text
          x="246"
          y="92"
          textAnchor="middle"
          fontSize="11"
          fontWeight="700"
          className="fill-danger"
        >
          {t('advertiser.shape.upright')}
        </text>
      </svg>
      <p className="text-xs text-sub">{t('advertiser.shape.hint')}</p>
    </figure>
  );
}
