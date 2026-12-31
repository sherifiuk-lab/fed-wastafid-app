import { useTranslation } from 'react-i18next';
import { HomeIcon } from '@/features/khawater/homeBits';
import { useRadioButton } from '@/features/khawater/radio/leave';

/** The radio goes on outside «الرئيسية»: this turns it off, and on again, from any page. */
export function RadioButton() {
  const { t } = useTranslation();
  const { used, on, toggle } = useRadioButton();
  if (!used) return null;
  return (
    <button
      type="button"
      data-radio-control
      aria-pressed={on}
      aria-label={on ? t('khawater.radio.mute') : t('khawater.radio.unmute')}
      onClick={toggle}
      className="relative grid size-9 shrink-0 place-items-center rounded-full bg-top-chip text-on-top hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-top after:absolute after:-inset-1 after:content-['']"
    >
      <HomeIcon name={on ? 'sound' : 'quiet'} size={19} />
    </button>
  );
}
