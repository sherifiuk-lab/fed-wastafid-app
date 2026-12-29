import type { ReactNode } from 'react';

/** A pushpin: filled when `on`. */
export function PinIcon({ on, size = 22 }: { on: boolean; size?: number }): ReactNode {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={on ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d="M9 3h6l-1 6 4 4v2H6v-2l4-4-1-6Z" />
      <path d="M12 15v6" />
    </svg>
  );
}
