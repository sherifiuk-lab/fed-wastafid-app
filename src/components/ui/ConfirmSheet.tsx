import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';

export function ConfirmSheet({
  open,
  title,
  body,
  confirmLabel,
  danger = false,
  busy = false,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  body?: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()} title={title} description={body}>
      <div className="flex flex-col gap-4 pb-2">
        {children}
        <div className="flex gap-2">
          <Button size="lg" className="flex-1" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            size="lg"
            className={
              danger ? 'flex-1 bg-danger text-white hover:bg-danger hover:opacity-90' : 'flex-1'
            }
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? t('common.loading') : confirmLabel}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
