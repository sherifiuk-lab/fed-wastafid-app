import { useTranslation } from 'react-i18next';
import { CakeIcon } from '@/components/icons';

/** A small cake next to a name on that member's birthday (only if they switched it on). */
export function CakeMark() {
  const { t } = useTranslation();
  return (
    <span className="ms-1 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-gold-soft align-middle text-gold-ink">
      <CakeIcon size={13} />
      <span className="sr-only">{t('birthday.birthdayToday')}</span>
    </span>
  );
}
