import { useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { PlayIcon } from '@/components/icons';
import { ExternalLinkButton } from '@/components/ExternalLinkButton';
import { Button } from '@/components/ui/Button';
import { toastError } from '@/components/ui/toast';
import { usePublicBase } from '@/features/account/queries';
import { adKind, youTubeThumb } from '@/lib/ads';
import { formatCompact } from '@/lib/format';
import { openExternal, whatsAppShareUrl } from '@/lib/whatsapp';
import { useSession } from '@/state/session';
import { AdVideo } from './AdVideo';
import { useWatchingAd } from '@/features/levels/adWatch';
import { useCountedView, useOnScreen } from './listPlayer';
import { buildAdShareText } from './shareText';

export interface AdTileData {
  id: string;
  url: string;
  media_type: string;
  /** Still picture of a video ('' or missing = none). */
  poster_url?: string | undefined;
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
  countViews = false,
}: {
  ad: AdTileData;
  top?: ReactNode;
  bottom?: ReactNode;
  /** Public page: 2 s on screen counts one view, in the same counter as the home strip. */
  countViews?: boolean;
}) {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone);
  const openAuth = useSession((s) => s.openAuth);
  const base = usePublicBase();
  const frame = useRef<HTMLDivElement>(null);
  const onScreen = useOnScreen(frame);
  useCountedView(ad.id, countViews && onScreen);
  useWatchingAd(ad.id, onScreen);
  const kind = adKind({ url: ad.url, mediaType: ad.media_type });
  const thumb = kind === 'image' || kind === 'video' ? null : youTubeThumb(ad.url);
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
      <div ref={frame}>
        {kind === 'video' ? (
          <AdVideo
            id={ad.id}
            url={ad.url}
            poster={ad.poster_url ?? ''}
            title={ad.title}
            onScreen={onScreen}
          />
        ) : kind === 'image' ? (
          <img
            src={ad.url}
            alt={ad.title}
            loading="lazy"
            className="aspect-video w-full bg-chip object-cover"
          />
        ) : (
          <button
            type="button"
            onClick={() => openExternal(ad.url)}
            aria-label={ad.title}
            className="relative grid aspect-video w-full place-items-center overflow-hidden bg-black text-white"
          >
            {thumb ? (
              <img
                src={thumb}
                alt=""
                className="absolute inset-0 size-full object-cover opacity-80"
              />
            ) : null}
            <span className="relative grid size-14 place-items-center rounded-full bg-black/60">
              <PlayIcon size={28} />
            </span>
          </button>
        )}
      </div>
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
