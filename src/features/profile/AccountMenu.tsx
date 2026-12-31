import { Capacitor } from '@capacitor/core';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { cn } from '@/components/ui/cn';
import { useRoles } from '@/features/advertiser/roles';
import { usePoints } from '@/features/account/queries';
import { useMyLevel } from '@/features/levels/queries';
import { useAdvertiserSheets } from '@/features/advertiser/sheetsStore';
import { useLiveNow } from '@/features/live/useLive';
import { formatCount } from '@/lib/format';
import { getRank } from '@/lib/rank';
import { legalUrl } from '@/lib/legal';
import { refreshSite } from '@/lib/refreshSite';
import { useTextLook } from '@/lib/textLook';
import { THEMES, useTheme } from '@/lib/theme';
import { checkNow, runningVersion } from '@/lib/liveUpdate';
import { toast, toastError } from '@/components/ui/toast';

export type AccountAction = 'share' | 'text' | 'edit' | 'pin' | 'logout' | 'delete';

const item =
  'flex min-h-tap cursor-pointer items-center rounded-lg ps-3 pe-3 text-base outline-none select-none data-[highlighted]:bg-chip';

/** The member's rank and how far the next one is. */
function RankHeader() {
  const { t } = useTranslation();
  const rank = getRank(usePoints());
  return (
    <Menu.Label className="flex flex-col gap-1.5 ps-3 pe-3 pt-2 pb-2">
      <span className="self-start rounded-pill bg-gold-soft px-3 py-1 text-sm font-bold text-gold-ink">
        {t(`tree.rank.${rank.key}`)}
      </span>
      {/* The line below says the same in words. */}
      <span aria-hidden className="flex h-1.5 overflow-hidden rounded-pill bg-chip">
        <span
          className="h-full rounded-pill bg-gold"
          style={{ width: `${String(rank.progress)}%` }}
        />
      </span>
      <span className="text-xs text-sub">
        {rank.next
          ? t('tree.rankNext', { count: rank.remaining, rank: t(`tree.rank.${rank.next}`) })
          : t('tree.rankTop')}
      </span>
    </Menu.Label>
  );
}

/** The member's level; opens it in «الميزانية». */
function LevelMenuItem() {
  const { t } = useTranslation();
  const d = useMyLevel().data;
  if (!d?.enabled || !d.level) return null;
  return (
    <Menu.Item className={cn(item, 'gap-1.5 font-semibold text-read')} asChild>
      <Link to="/budget?tab=level">
        <span aria-hidden>{d.level.emoji}</span>
        {t('levels.levelN', { n: formatCount(d.level.level), name: d.level.name })}
      </Link>
    </Menu.Item>
  );
}

/** The broadcasts I watched, and my own for who may broadcast. */
function LiveMenuItems() {
  const { t } = useTranslation();
  const now = useLiveNow().data;
  return (
    <>
      <Menu.Item className={item} asChild>
        <Link to="/live-activity">{t('live.activity')}</Link>
      </Menu.Item>
      {now?.can_host ? (
        <Menu.Item className={item} asChild>
          <Link to="/my-lives">{t('live.mine')}</Link>
        </Menu.Item>
      ) : null}
    </>
  );
}

const THEME_ICON = { light: '☀️', basic: '🌿', dark: '🌙', device: '📱' } as const;

/** Light, basic, dark, or as the phone is. The menu stays open: the change is seen at once. */
function ThemeItems() {
  const { t } = useTranslation();
  const theme = useTheme((s) => s.theme);
  const setTheme = useTheme((s) => s.setTheme);
  return (
    <>
      <Menu.Label className="ps-3 pe-3 pt-2 pb-1 text-sm font-bold">{t('theme.title')}</Menu.Label>
      <Menu.RadioGroup value={theme} className="grid grid-cols-4 gap-1 px-1.5 pb-1.5">
        {THEMES.map((k) => (
          <Menu.RadioItem
            key={k}
            value={k}
            onSelect={(e) => {
              e.preventDefault();
              setTheme(k);
            }}
            className="flex min-h-14 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border-2 border-transparent bg-chip text-xs font-bold outline-none select-none data-[highlighted]:bg-chip-hover data-[state=checked]:border-air"
          >
            <span aria-hidden className="text-lg leading-6">
              {THEME_ICON[k]}
            </span>
            {t(`theme.${k}`)}
          </Menu.RadioItem>
        ))}
      </Menu.RadioGroup>
    </>
  );
}

/** «⋮» next to the profile photo: rank, level, sharing, the member's coupons/prizes, and settings. */
export function AccountMenu({ onSelect }: { onSelect: (action: AccountAction) => void }) {
  const { t } = useTranslation();
  const font = useTextLook((s) => s.font);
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
          className="fw-fade-in z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-64 overflow-y-auto rounded-xl bg-surface p-1.5 text-ink shadow-lg ring-1 ring-line"
        >
          <RankHeader />
          <LevelMenuItem />
          <Menu.Item className={item} onSelect={() => onSelect('share')}>
            {t('follows.share.button')}
          </Menu.Item>
          <LiveMenuItems />
          <Menu.Separator className="my-1 h-px bg-line" />
          <ThemeItems />
          <Menu.Item className={cn(item, 'gap-2')} onSelect={() => onSelect('text')}>
            <span className="flex-1">{t('textLook.title')}</span>
            <span className="text-sm text-sub">{t(`textLook.fonts.${font}`)}</span>
          </Menu.Item>
          <Menu.Separator className="my-1 h-px bg-line" />
          {roles.advertiser ? (
            <>
              <Menu.Item className={item} onSelect={() => openSheet('myOffers')}>
                {t('advertiser.coupon.mine')}
              </Menu.Item>
              <Menu.Item className={item} onSelect={() => openSheet('helpers')}>
                {t('advertiser.helpers.title')}
              </Menu.Item>
            </>
          ) : null}
          {roles.rewards ? (
            <Menu.Item className={item} onSelect={() => openSheet('myRewards')}>
              {t('advertiser.myRewards')}
            </Menu.Item>
          ) : null}
          {roles.delegate ? (
            <Menu.Item className={item} onSelect={() => openSheet('deliver')}>
              {t('advertiser.helpers.deliverTitle')}
            </Menu.Item>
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
