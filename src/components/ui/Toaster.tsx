import { useEffect } from 'react';
import { cn } from './cn';
import { useToasts, type Toast } from './toast';

function ToastItem({ item }: { item: Toast }) {
  const dismiss = useToasts((s) => s.dismiss);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      dismiss(item.id);
    }, 3500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [dismiss, item.id]);
  return (
    <div
      className={cn(
        'fw-fade-in pointer-events-auto rounded-chip px-4 py-3 text-sm font-semibold text-white',
        item.tone === 'error' ? 'bg-danger' : 'bg-[#323232]',
      )}
    >
      {item.text}
    </div>
  );
}

export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[max(16px,env(safe-area-inset-bottom))] z-[60] mx-auto flex max-w-lg flex-col gap-2 ps-4 pe-4"
    >
      {toasts.map((t) => (
        <ToastItem key={t.id} item={t} />
      ))}
    </div>
  );
}
