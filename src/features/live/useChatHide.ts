import { useRef, useState, type PointerEvent } from 'react';
import type { LiveComment } from '@/api/live';
import { swipeOf } from './reactions';

/**
 * The comments follow the finger off the picture and come back, like Facebook's. `away` puts them
 * aside while something else needs the screen (a draw).
 */
export function useChatHide(comments: LiveComment[], away: boolean) {
  const [hidden, setHidden] = useState(false);
  // The last comment read before hiding: the button counts what came after it.
  const [read, setRead] = useState(0);
  const chat = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const newest = comments.at(-1)?.id ?? 0;

  const set = (h: boolean) => {
    if (h) setRead(newest);
    setHidden(h);
  };
  const [was, setWas] = useState(away);
  if (was !== away) {
    setWas(away);
    set(away);
  }
  const move = (x: number) => {
    if (chat.current) chat.current.style.transform = x > 0 ? `translateX(${String(x)}px)` : '';
  };
  // Sheets are inside in React but not on the screen.
  const mine = (e: PointerEvent) =>
    e.currentTarget.contains(e.target as Node) && !(e.target instanceof HTMLInputElement);
  const layer = {
    onPointerDown: (e: PointerEvent) => {
      from.current = e.isPrimary && mine(e) ? { x: e.clientX, y: e.clientY } : null;
    },
    onPointerMove: (e: PointerEvent) => {
      const f = from.current;
      if (!f || hidden) return;
      const dx = e.clientX - f.x;
      move(dx > 12 && dx > Math.abs(e.clientY - f.y) ? dx : 0);
    },
    onPointerUp: (e: PointerEvent) => {
      const f = from.current;
      from.current = null;
      move(0);
      const to = f && swipeOf(e.clientX - f.x, e.clientY - f.y);
      if (to) set(to === 'hide');
    },
    onPointerCancel: () => {
      from.current = null;
      move(0);
    },
  };
  return {
    hidden,
    toggle: () => {
      set(!hidden);
    },
    unread: hidden ? comments.filter((c) => c.id > read).length : 0,
    chat,
    layer,
  };
}
