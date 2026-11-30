import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { isIos, useInstall } from './installState';

/** Manual "add to home screen" steps for browsers that can't show the install dialog. */
export function InstallSheet() {
  const { t } = useTranslation();
  const open = useInstall((s) => s.helpOpen);
  const setOpen = useInstall((s) => s.setHelpOpen);
  const steps = isIos()
    ? [t('install.iosStep1'), t('install.iosStep2'), t('install.iosStep3')]
    : [t('install.otherStep1'), t('install.otherStep2')];

  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={t('install.title')}
      description={t('install.description')}
    >
      <ol className="flex flex-col gap-3">
        {steps.map((step, i) => (
          <li key={step} className="flex items-start gap-3">
            <span
              aria-hidden
              className="grid size-7 shrink-0 place-items-center rounded-full bg-chip text-sm font-bold"
            >
              {i + 1}
            </span>
            <span className="pt-0.5">{step}</span>
          </li>
        ))}
      </ol>
      {isIos() ? <p className="mt-3 text-sm text-sub">{t('install.iosSafariOnly')}</p> : null}
      <Button variant="primary" block className="mt-5" onClick={() => setOpen(false)}>
        {t('install.done')}
      </Button>
    </Sheet>
  );
}
