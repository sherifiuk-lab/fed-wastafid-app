import type { ButtonHTMLAttributes } from 'react';
import { cn } from './cn';

type Variant = 'primary' | 'secondary' | 'wa' | 'gold' | 'danger' | 'ghost';
type Size = 'sm' | 'md' | 'lg';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-primary text-on-primary hover:opacity-90',
  secondary: 'bg-chip text-ink hover:bg-chip-hover',
  wa: 'bg-wa font-bold text-on-wa hover:opacity-90',
  gold: 'bg-gold text-on-gold hover:opacity-90',
  danger: 'bg-chip text-danger hover:bg-chip-hover',
  ghost: 'bg-transparent text-ink hover:bg-chip',
};

const SIZES: Record<Size, string> = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-9 px-4 text-sm',
  lg: 'h-11 px-5 text-base',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  block?: boolean;
}

/**
 * YouTube-style pill (HANDOFF §2.1): 36px tall, fully rounded. The invisible ::after
 * extends the touch target to 44px without changing the look.
 */
export function Button({
  variant = 'secondary',
  size = 'md',
  block = false,
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center gap-1.5 rounded-pill font-semibold whitespace-nowrap transition-colors select-none',
        "after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink',
        'disabled:pointer-events-none disabled:opacity-50',
        VARIANTS[variant],
        SIZES[size],
        block && 'w-full',
        className,
      )}
      {...(variant === 'wa' ? { 'data-brand-green': '' } : {})}
      {...props}
    />
  );
}
