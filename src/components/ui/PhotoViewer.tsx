import * as Dialog from '@radix-ui/react-dialog';
import { useTranslation } from 'react-i18next';

/** A profile photo shown big on a dark screen, like social apps. Tap anywhere or × to close. */
export function PhotoViewer({
  src,
  name,
  open,
  onOpenChange,
}: {
  src: string;
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fw-fade-in fixed inset-0 z-50 bg-black/95" />
        <Dialog.Content
          aria-describedby={undefined}
          onClick={() => onOpenChange(false)}
          className="fw-fade-in fixed inset-0 z-50 flex flex-col items-center justify-center pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] outline-none"
        >
          <Dialog.Title className="sr-only">{t('member.photoOf', { name })}</Dialog.Title>
          <Dialog.Close
            aria-label={t('common.close')}
            className="absolute end-3 top-[max(12px,env(safe-area-inset-top))] grid size-11 place-items-center rounded-full bg-white/15 text-2xl text-white hover:bg-white/25"
          >
            <span aria-hidden>×</span>
          </Dialog.Close>
          <img
            src={src}
            alt={t('member.photoOf', { name })}
            className="aspect-square w-full max-w-lg object-cover"
          />
          <p className="mt-4 px-4 text-center text-lg font-bold text-white">{name}</p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
