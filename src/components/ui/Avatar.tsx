import type { CSSProperties } from 'react';
import { initial } from '@/lib/format';
import { cn } from './cn';

const PALETTE = ['#008069', '#E4572E', '#6C4AB6', '#00A884', '#FF8A3D', '#2F6E9E', '#D6336C'];

function colorFor(seed: string): string {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length] ?? '#008069';
}

export interface AvatarProps {
  name: string;
  seed: string;
  src?: string | null | undefined;
  size?: number;
  className?: string;
  /** Extra inline style, e.g. a ring colour. */
  style?: CSSProperties;
}

export function Avatar({ name, seed, src, size = 40, className, style: extra }: AvatarProps) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.42), ...extra };
  if (src) {
    return (
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        style={style}
        className={cn('shrink-0 rounded-full object-cover', className)}
      />
    );
  }
  return (
    <span
      aria-hidden
      style={{ ...style, background: colorFor(seed) }}
      className={cn(
        'grid shrink-0 place-items-center rounded-full font-bold text-white',
        className,
      )}
    >
      {initial(name)}
    </span>
  );
}
