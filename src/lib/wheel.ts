/** Wheel palette (HANDOFF §9). */
export const WHEEL_COLORS = [
  '#008069',
  '#F2B100',
  '#E4572E',
  '#6C4AB6',
  '#00A884',
  '#FF8A3D',
  '#2F6E9E',
  '#D6336C',
] as const;

/** Light segments get dark text, the rest white (both ≥ 4.5:1). */
const DARK_TEXT = new Set<string>(['#F2B100', '#FF8A3D', '#00A884']);

export const MIN_SEGMENTS = 8;
export const MAX_LABEL = 11;

export interface Segment {
  label: string;
  key: string;
  color: string;
  textColor: string;
}

export function truncateLabel(name: string, max = MAX_LABEL): string {
  const value = name.trim();
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

/**
 * At least 8 slices: entrants repeat to fill the wheel, and an empty wheel shows a placeholder.
 * Colours never repeat next to each other, including across the last/first seam.
 */
export function buildSegments(
  entrants: readonly { name: string; key: string }[],
  placeholder: string,
): Segment[] {
  const source = entrants.length ? entrants : [{ name: placeholder, key: '' }];
  const count = Math.max(MIN_SEGMENTS, source.length);
  const segments: Segment[] = [];
  for (let i = 0; i < count; i += 1) {
    const entrant = source[i % source.length] ?? { name: placeholder, key: '' };
    let color: string = WHEEL_COLORS[i % WHEEL_COLORS.length] ?? WHEEL_COLORS[0];
    const first = segments[0]?.color;
    if (i === count - 1 && count > 1 && color === first) color = WHEEL_COLORS[2];
    segments.push({
      label: truncateLabel(entrant.name),
      key: entrant.key,
      color,
      textColor: DARK_TEXT.has(color) ? '#0F0F0F' : '#FFFFFF',
    });
  }
  return segments;
}

/** A place on the wheel nobody took yet. */
const FREE = { key: '', color: '#DCE8E4', textColor: '#3F564F' };

/**
 * The wheel of a round still open: who joined, then up to four of the places left (more only to
 * reach eight slices), so people see the room they can take.
 */
export function openSegments(
  entrants: readonly { name: string; key: string }[],
  left: number,
  free: string,
): Segment[] {
  const n = entrants.length;
  const places = Math.max(MIN_SEGMENTS - n, Math.min(4, Math.max(0, left)));
  const taken = n ? buildSegments(entrants, free).slice(0, n) : [];
  return [...taken, ...Array.from({ length: places }, () => ({ ...FREE, label: free }))];
}

/** Two decimals without "-0.00". */
const fixed = (v: number) => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);

const point = (deg: number, r: number) => {
  const rad = (deg * Math.PI) / 180;
  return [r * Math.sin(rad), -r * Math.cos(rad)] as const;
};

/** Pie slice i of n, angles clockwise from 12 o'clock, centred on (0,0). */
export function slicePath(i: number, n: number, radius: number): string {
  const a = 360 / n;
  const [x1, y1] = point(i * a, radius);
  const [x2, y2] = point((i + 1) * a, radius);
  return `M0,0 L${fixed(x1)},${fixed(y1)} A${String(radius)},${String(radius)} 0 ${a > 180 ? '1' : '0'} 1 ${fixed(x2)},${fixed(y2)} Z`;
}

/**
 * Label along the slice's middle radius. On the left half the text is turned 180° so it
 * never reads upside down (HANDOFF §3.5).
 */
export function labelTransform(
  i: number,
  n: number,
  radius: number,
  at = 0.58,
): { transform: string; flipped: boolean; angle: number; x: number } {
  const mid = (i + 0.5) * (360 / n);
  const flipped = mid > 180;
  const angle = flipped ? mid + 90 : mid - 90;
  const x = (flipped ? -1 : 1) * radius * at;
  return {
    transform: `rotate(${angle.toFixed(2)}) translate(${x.toFixed(1)},0)`,
    flipped,
    angle,
    x,
  };
}

const mod = (x: number, m: number) => ((x % m) + m) % m;

/**
 * Absolute rotation (degrees, clockwise) that brings slice `index` under the top pointer
 * after `turns` full turns. `jitter` (−0.5…0.5 of a slice) avoids stopping on the exact centre.
 */
export function spinTarget(
  current: number,
  index: number,
  n: number,
  turns = 6,
  jitter = 0,
): number {
  const a = 360 / n;
  const centre = (index + 0.5 + Math.max(-0.4, Math.min(0.4, jitter))) * a;
  return current + turns * 360 + mod(-centre - current, 360);
}

/** Which slice sits under the top pointer for a given rotation. */
export function sliceAtPointer(rotation: number, n: number): number {
  return Math.floor(mod(-rotation, 360) / (360 / n)) % n;
}

/** mm:ss, or h:mm:ss from an hour up; never negative. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(total / 3600);
  const rest = `${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`;
  return h ? `${String(h)}:${rest}` : rest;
}

/** 4:12 */
export const clock = (seconds: number): string => {
  const s = Math.round(seconds);
  return `${String(Math.floor(s / 60))}:${String(s % 60).padStart(2, '0')}`;
};
