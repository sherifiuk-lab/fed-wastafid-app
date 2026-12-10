import { Capacitor } from '@capacitor/core';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { useTranslation } from 'react-i18next';
import { cn } from '@/components/ui/cn';
import { useRoles } from '@/features/advertiser/roles';
import { useAdvertiserSheets } from '@/features/advertiser/sheetsStore';
import { legalUrl } from '@/lib/legal';
import { refreshSite } from '@/lib/refreshSite';
import { checkNow, runningVersion } from '@/lib/liveUpdate';
import { toast, toastError } from '@/components/ui/toast';

export type AccountAction = 'edit' | 'pin' | 'logout' | 'delete';

const item =
  'flex min-h-tap cursor-pointer items-center rounded-lg ps-3 pe-3 text-base outline-none select-none data-[highlighted]:bg-chip';

/** «⋮» next to the profile photo: advertiser/reward tools (if allowed) and account settings. */
export function AccountMenu({ onSelect }: { onSelect: (action: AccountAction) => void }) {
  const { t } = useTranslation();
  const roles = useRoles();
  const openSheet = useAdvertiserSheets((s) => s.open);
  const lookForUpdate = async () => {
    const r = await checkNow();
    if (r === 'latest') toast(t('install.liveUpdate.latest'));
    else if (r === 'ready') toast(t('install.liveUpdate.downloading'));
    else if (r === 'failed') toastError(t('install.liveUpdate.failed'));
  };
  return (
    <Menu.Root dir="rtl" modal={false}>
      <Menu.Trigger
        aria-label={t('profile.settings')}
        className="relative grid size-9 place-items-center rounded-full bg-chip text-xl leading-none font-bold text-ink hover:bg-chip-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink after:absolute after:-inset-1 after:content-['']"
      >
        <span aria-hidden>⋮</span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="start"
          sideOffset={6}
          className="fw-fade-in z-50 min-w-56 rounded-xl bg-surface p-1.5 text-ink shadow-lg ring-1 ring-line"
        >
          {roles.advertiser ? (
            <>
              <Menu.Item className={cn(item, 'font-semibold')} onSelect={() => openSheet('ad')}>
                + {t('home.ads.publish')}
              </Menu.Item>
              <Menu.Item className={item} onSelect={() => openSheet('myAds')}>
                {t('advertiser.myAds')}
              </Menu.Item>
            </>
          ) : null}
          {roles.coupons ? (
            <Menu.Item className={cn(item, 'font-semibold')} onSelect={() => openSheet('coupon')}>
              + {t('advertiser.coupon.new')}
            </Menu.Item>
          ) : null}
          {roles.advertiser ? (
            <Menu.Item className={item} onSelect={() => openSheet('myOffers')}>
              {t('advertiser.coupon.mine')}
            </Menu.Item>
          ) : null}
          {roles.advertiser ? (
            <Menu.Item className={item} onSelect={() => openSheet('helpers')}>
              {t('advertiser.helpers.title')}
            </Menu.Item>
          ) : null}
          {roles.delegate ? (
            <Menu.Item className={cn(item, 'font-semibold')} onSelect={() => openSheet('deliver')}>
              {t('advertiser.helpers.deliverTitle')}
            </Menu.Item>
          ) : null}
          {roles.rewards ? (
            <>
              <Menu.Item className={cn(item, 'font-semibold')} onSelect={() => openSheet('reward')}>
                + {t('advertiser.createReward')}
              </Menu.Item>
              <Menu.Item className={item} onSelect={() => openSheet('myRewards')}>
                {t('advertiser.myRewards')}
              </Menu.Item>
            </>
          ) : null}
          {roles.advertiser || roles.rewards || roles.delegate ? (
            <Menu.Separator className="my-1 h-px bg-line" />
          ) : null}
          <Menu.Item className={item} onSelect={() => onSelect('edit')}>
            {t('profile.edit')}
          </Menu.Item>
          <Menu.Item className={item} onSelect={() => onSelect('pin')}>
            {t('profile.changePin')}
          </Menu.Item>
          <Menu.Separator className="my-1 h-px bg-line" />
          <Menu.Item
            className={cn(item, 'font-semibold text-danger')}
            onSelect={() => onSelect('logout')}
          >
            {t('profile.logout')}
          </Menu.Item>
          <Menu.Separator className="my-1 h-px bg-line" />
          <Menu.Item className={cn(item, 'text-sm')} asChild>
            <a href={legalUrl('privacy')} target="_blank" rel="noopener noreferrer">
              {t('profile.privacy')}
            </a>
          </Menu.Item>
          <Menu.Item className={cn(item, 'text-sm')} asChild>
            <a href={legalUrl('terms')} target="_blank" rel="noopener noreferrer">
              {t('profile.terms')}
            </a>
          </Menu.Item>
          {Capacitor.isNativePlatform() ? (
            <Menu.Item className={cn(item, 'text-sm')} onSelect={() => void lookForUpdate()}>
              <span className="flex flex-col">
                {t('install.liveUpdate.check')}
                <span className="text-xs text-sub" dir="auto">
                  {t('install.liveUpdate.version', { v: runningVersion() })}
                </span>
              </span>
            </Menu.Item>
          ) : (
            <Menu.Item className={cn(item, 'text-sm')} onSelect={() => void refreshSite()}>
              {t('install.refreshMenu')}
            </Menu.Item>
          )}
          <Menu.Item className={cn(item, 'text-sm text-sub')} onSelect={() => onSelect('delete')}>
            {t('profile.deleteAccount')}
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
