import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ExternalLinkButton } from '@/components/ExternalLinkButton';
import { Button } from '@/components/ui/Button';
import { toastError } from '@/components/ui/toast';
import { usePublicBase } from '@/features/account/queries';
import { formatCompact } from '@/lib/format';
import { openExternal, whatsAppShareUrl } from '@/lib/whatsapp';
import { useSession } from '@/state/session';
import { buildAdShareText } from './shareText';

export interface AdTileData {
  id: string;
  url: string;
  media_type: string;
  title: string;
  description: string;
  link: string;
  views: number;
  opens?: number;
  reward_id?: string | null | undefined;
  coupon_id?: string | null | undefined;
}

const chip =
  'inline-flex h-8 items-center rounded-pill bg-gold-soft px-3 text-xs font-semibold whitespace-nowrap text-gold-ink';

/**
 * One ad as a card (two per row): picture or video, title, description, its numbers and every
 * button the ad has: share, its link (coloured by platform), its prize and its coupon.
 * `top` and `bottom` let the owner's list add a status chip and edit / delete.
 */
export function AdTile({
  ad,
  top,
  bottom,
}: {
  ad: AdTileData;
  top?: ReactNode;
  bottom?: ReactNode;
}) {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone);
  const openAuth = useSession((s) => s.openAuth);
  const base = usePublicBase();
  const share = () => {
    if (!phone) {
      openAuth({ mode: 'signup' });
      return;
    }
    if (!base) {
      toastError(t('tree.noPublicLink'));
      return;
    }
    openExternal(whatsAppShareUrl(buildAdShareText(t, base, phone, ad)));
  };
  return (
    <article className="flex h-full w-full flex-col overflow-hidden rounded-xl bg-surface ring-1 ring-line">
      {ad.media_type === 'video' ? (
        <video
          src={ad.url}
          muted
          playsInline
          preload="metadata"
          aria-label={ad.title}
          className="aspect-square w-full bg-chip object-cover"
        />
      ) : (
        <img
          src={ad.url}
          alt={ad.title}
          loading="lazy"
          className="aspect-square w-full bg-chip object-cover"
        />
      )}
      <div className="flex flex-1 flex-col gap-1.5 p-2.5">
        {top}
        <h4 className="line-clamp-2 text-sm leading-snug font-bold">{ad.title}</h4>
        {ad.description ? <p className="line-clamp-2 text-xs text-sub">{ad.description}</p> : null}
        <p className="text-xs text-sub tabular-nums">
          {t('home.ads.views', { formatted: formatCompact(ad.views) })}
          {ad.opens !== undefined
            ? ` • ${t('advertiser.tileOpens', { count: formatCompact(ad.opens) })}`
            : ''}
        </p>
        <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
          <Button size="sm" onClick={share}>
            {t('share.button')}
          </Button>
          {ad.link ? <ExternalLinkButton url={ad.link} compact /> : null}
          {ad.reward_id ? (
            <Link to={`/rewards/draw/${ad.reward_id}`} className={chip}>
              {t('home.ads.prizeLink')}
            </Link>
          ) : null}
          {ad.coupon_id ? (
            <Link to="/rewards/coupons" className={chip}>
              {t('home.ads.couponLink')}
            </Link>
          ) : null}
        </div>
        {bottom}
      </div>
    </article>
  );
}
