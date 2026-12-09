import { useRef } from 'react';

/**
 * Tap → onTap; hold (450 ms) or right-click → onHold, like the big social apps.
 * Spread the result on a button.
 */
export function useLongPress(onTap: () => void, onHold: () => void, ms = 450) {
  const timer = useRef<number | null>(null);
  const held = useRef(false);
  const clear = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  return {
    onPointerDown: () => {
      held.current = false;
      clear();
      timer.current = window.setTimeout(() => {
        held.current = true;
        onHold();
      }, ms);
    },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
    onContextMenu: (e: { preventDefault: () => void }) => {
      e.preventDefault();
      clear();
      held.current = true;
      onHold();
    },
    onClick: () => {
      if (held.current) {
        held.current = false;
        return;
      }
      onTap();
    },
  };
}
