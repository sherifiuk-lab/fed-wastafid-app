import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { COMMENT_ORDERS, type CommentOrder } from './commentOrder';

/** «الأحدث ▾» over the comments: how to order them, like the big apps. */
export function CommentOrderButton({
  order,
  onOrder,
}: {
  order: CommentOrder;
  onOrder: (o: CommentOrder) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={t('khawater.order.label', { order: t(`khawater.order.${order}`) })}
        onClick={() => {
          setOpen(true);
        }}
        className="mb-2 flex h-9 items-center gap-1 text-[14.5px] font-bold text-sub"
      >
        {t(`khawater.order.${order}`)}
        <svg aria-hidden viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
          <path d="M7 10h10l-5 5.5z" />
        </svg>
      </button>
      <Sheet open={open} onOpenChange={setOpen} title={t('khawater.order.title')}>
        <div role="radiogroup" aria-label={t('khawater.order.title')} className="-mx-4 pb-2">
          {COMMENT_ORDERS.map((o) => (
            <button
              key={o}
              type="button"
              role="radio"
              aria-checked={o === order}
              onClick={() => {
                onOrder(o);
                setOpen(false);
              }}
              className="flex min-h-16 w-full items-center gap-3 px-5 py-2.5 text-start hover:bg-chip"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-bold">{t(`khawater.order.${o}`)}</span>
                <span className="block text-[13.5px] text-sub">{t(`khawater.order.${o}Hint`)}</span>
              </span>
              <span
                aria-hidden
                className={cn(
                  'grid size-6 shrink-0 place-items-center rounded-full border-2',
                  o === order ? 'border-brand bg-brand text-white' : 'border-line',
                )}
              >
                {o === order ? '✓' : ''}
              </span>
            </button>
          ))}
        </div>
      </Sheet>
    </>
  );
}
