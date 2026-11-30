import * as Dialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

export interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** When false the user must complete the sheet (no close button, no outside/escape close). */
  dismissible?: boolean;
  children: ReactNode;
}

/** Bottom sheet: one of the few raised surfaces allowed by the design (HANDOFF §9). */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  dismissible = true,
  children,
}: SheetProps) {
  const { t } = useTranslation();
  const block = (e: Event) => {
    if (!dismissible) e.preventDefault();
  };
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fw-fade-in fixed inset-0 z-40 bg-black/45" />
        <Dialog.Content
          // Focus the sheet itself, not the close button or a field (no keyboard pop-up on phones).
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)?.focus();
          }}
          onEscapeKeyDown={block}
          onPointerDownOutside={block}
          onInteractOutside={block}
          {...(description ? {} : { 'aria-describedby': undefined })}
          className="fw-sheet-in fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-sheet bg-surface pb-[max(16px,env(safe-area-inset-bottom))] text-ink outline-none"
        >
          <div aria-hidden className="mx-auto mt-2 h-1 w-10 rounded-pill bg-line" />
          <div className="flex items-start gap-3 ps-4 pe-2 pt-3">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-lg font-bold">{title}</Dialog.Title>
              {description ? (
                <Dialog.Description className="mt-1 text-sm text-sub">
                  {description}
                </Dialog.Description>
              ) : null}
            </div>
            {dismissible ? (
              <Dialog.Close
                aria-label={t('common.close')}
                className="relative grid size-9 shrink-0 place-items-center rounded-full bg-chip text-lg hover:bg-chip-hover after:absolute after:-inset-1 after:content-['']"
              >
                <span aria-hidden>×</span>
              </Dialog.Close>
            ) : null}
          </div>
          <div className="overflow-y-auto ps-4 pe-4 pt-4">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
