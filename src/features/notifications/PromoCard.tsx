import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ExternalLinkButton } from '@/components/ExternalLinkButton';
import { FollowButton } from '@/features/engagement/FollowButton';
import type { Promo } from './promo';

/** The advertiser under a promo notice: name, governorate, follow and shortcuts. */
export function PromoCard({ promo }: { promo: Promo }) {
  const { t } = useTranslation();
  const chip =
    'inline-flex h-9 items-center rounded-pill bg-gold-soft px-4 text-sm font-semibold whitespace-nowrap text-gold-ink';
  return (
    <div className="mt-2 flex flex-col gap-2 rounded-chip bg-chip p-3">
      <p className="text-sm font-bold">
        <Link to={`/advertiser/${promo.id}`} className="underline">
          {promo.name}
        </Link>
        {promo.governorate ? (
          <span className="font-normal text-sub"> • {promo.governorate}</span>
        ) : null}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <FollowButton id={promo.id} />
        {promo.coupons ? (
          <Link to="/rewards/coupons" className={chip}>
            {t('notifications.promo.coupons')}
          </Link>
        ) : null}
        {promo.rewards ? (
          <Link to="/rewards" className={chip}>
            {t('notifications.promo.rewards')}
          </Link>
        ) : null}
        {promo.link ? <ExternalLinkButton url={promo.link} /> : null}
      </div>
    </div>
  );
}
