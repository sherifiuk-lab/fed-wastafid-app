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
  /** Draws the green «online» dot on the edge of the photo. */
  online?: boolean | undefined;
}

export function Avatar({ online, ...props }: AvatarProps) {
  if (!online) return <Face {...props} />;
  return (
    <span className="relative inline-flex shrink-0 align-top">
      <Face {...props} />
      <OnlineDot size={props.size ?? 40} />
    </span>
  );
}

/** The green dot: about a quarter of the photo, at its bottom corner, ringed by the page colour. */
export function OnlineDot({ size }: { size: number }) {
  const dot = Math.max(10, Math.round(size * 0.26));
  return (
    <span
      aria-hidden
      data-online-dot=""
      style={{ width: dot, height: dot, borderWidth: Math.max(2, Math.round(dot / 5)) }}
      className="absolute start-0 bottom-0 rounded-full border-surface bg-wa"
    />
  );
}

function Face({ name, seed, src, size = 40, className }: Omit<AvatarProps, 'online'>) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.42) };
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
