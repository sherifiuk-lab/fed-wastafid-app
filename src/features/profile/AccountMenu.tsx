import * as Menu from '@radix-ui/react-dropdown-menu';
import { useTranslation } from 'react-i18next';
import { cn } from '@/components/ui/cn';

export type AccountAction = 'edit' | 'pin' | 'logout';

const item =
  'flex min-h-tap cursor-pointer items-center rounded-lg ps-3 pe-3 text-base outline-none select-none data-[highlighted]:bg-chip';

/** «⋮» next to the profile photo: account settings (edit, PIN, logout). */
export function AccountMenu({ onSelect }: { onSelect: (action: AccountAction) => void }) {
  const { t } = useTranslation();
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
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
