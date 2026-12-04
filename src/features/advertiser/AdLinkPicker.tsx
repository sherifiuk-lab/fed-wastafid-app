import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getMyAds } from '@/api/advertisers';
import { useSession } from '@/state/session';
import { SelectField } from '@/components/ui/Field';

/** «اربط بإعلان»: the ad whose home-page button leads to this prize / coupon. */
export function AdLinkPicker({
  ads,
  value,
  onChange,
}: {
  ads: readonly { id: string; title: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation();
  if (!ads.length) return null;
  return (
    <SelectField
      label={t('advertiser.adLink.label')}
      placeholder={t('advertiser.adLink.none')}
      options={ads.map((a) => ({ value: a.id, label: a.title || t('home.share.untitled') }))}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** The same picker over the signed-in member's own ads (pending ones too). */
export function MyAdLinkPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const phone = useSession((s) => s.account?.phone ?? '');
  const q = useQuery({
    queryKey: ['my-ads', phone],
    queryFn: () => getMyAds(phone),
    enabled: Boolean(phone),
  });
  return (
    <AdLinkPicker
      ads={(q.data ?? []).filter((a) => a.status !== 'rejected')}
      value={value}
      onChange={onChange}
    />
  );
}
