import { useLayoutEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { MAX_SCALE, MIN_SCALE, textPicture, type VideoText } from './videoText';

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** One text, drawn by the code that draws it into the video. */
function Words({
  value,
  video,
  onOpen,
  onChange,
}: {
  value: VideoText;
  video: { w: number; h: number };
  onOpen: () => void;
  onChange: (v: VideoText) => void;
}) {
  const host = useRef<HTMLButtonElement>(null);
  const { text, style, colour, scale } = value;
  useLayoutEffect(() => {
    let live = true;
    const draw = () => {
      if (!live) return;
      const pic = textPicture(
        { id: 0, text, style, colour, scale, x: 0, y: 0, angle: 0 },
        video.w,
        video.h,
      );
      pic.style.width = '100%';
      pic.setAttribute('aria-hidden', 'true');
      if (host.current) {
        host.current.style.width = `${String((pic.width / video.w) * 100)}%`;
        host.current.replaceChildren(pic);
      }
    };
    draw();
    // The app's letters may still be on their way.
    void document.fonts
      .load(`800 20px ${getComputedStyle(document.body).fontFamily}`, text)
      .then(draw, () => undefined);
    return () => {
      live = false;
    };
  }, [text, style, colour, scale, video.w, video.h]);
  return (
    <button
      ref={host}
      type="button"
      data-text={value.id}
      aria-label={text}
      onClick={onOpen}
      onKeyDown={(e) => {
        const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
          e.key
        ];
        if (!by) return;
        e.preventDefault();
        onChange({
          ...value,
          x: clamp(value.x + (by[0] ?? 0) * 0.02, 0, 1),
          y: clamp(value.y + (by[1] ?? 0) * 0.02, 0, 1),
        });
      }}
      style={{
        left: `${String(value.x * 100)}%`,
        top: `${String(value.y * 100)}%`,
        transform: `translate(-50%, -50%) rotate(${String(value.angle)}rad)`,
      }}
      className="absolute max-w-none cursor-move touch-none"
    />
  );
}

/**
 * The video with the words over it. One finger on the words moves them; a second finger anywhere makes
 * them bigger or turns them; a tap on them opens them, a tap elsewhere is `onTap`.
 */
export function TextStage({
  texts,
  active,
  video,
  onChange,
  onOpen,
  onTap,
  children,
}: {
  texts: VideoText[];
  active: number | null;
  video: { w: number; h: number };
  onChange: (v: VideoText) => void;
  onOpen: (id: number) => void;
  onTap: () => void;
  children: ReactNode;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const held = useRef<{ text: VideoText; from: { x: number; y: number }[] } | null>(null);
  const moved = useRef(false);

  const hold = (id: number | null) => {
    const text = texts.find((t) => t.id === id);
    held.current = text ? { text, from: [...fingers.current.values()] } : null;
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.current.size === 1) {
      moved.current = false;
      const on = (e.target as Element).closest('[data-text]')?.getAttribute('data-text');
      hold(on ? Number(on) : null);
    } else {
      hold(held.current?.text.id ?? active ?? texts.at(-1)?.id ?? null);
    }
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!fingers.current.has(e.pointerId)) return;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const h = held.current;
    const box = stage.current?.getBoundingClientRect();
    if (!h || !box) return;
    const now = [...fingers.current.values()];
    const [a0, b0] = h.from;
    const [a, b] = now;
    if (!a0 || !a) return;
    const middle = (p: { x: number; y: number }, q?: { x: number; y: number }) =>
      q ? { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } : p;
    const from = middle(a0, b0);
    const to = middle(a, b);
    if (!moved.current && !b && Math.hypot(to.x - from.x, to.y - from.y) < 6) return;
    moved.current = true;
    const next = {
      ...h.text,
      x: clamp(h.text.x + (to.x - from.x) / box.width, 0, 1),
      y: clamp(h.text.y + (to.y - from.y) / box.height, 0, 1),
    };
    if (b0 && b) {
      const grown =
        Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, Math.hypot(b0.x - a0.x, b0.y - a0.y));
      next.scale = clamp(h.text.scale * grown, MIN_SCALE, MAX_SCALE);
      next.angle =
        h.text.angle + Math.atan2(b.y - a.y, b.x - a.x) - Math.atan2(b0.y - a0.y, b0.x - a0.x);
    }
    onChange(next);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    fingers.current.delete(e.pointerId);
    // The finger that stays goes on from here.
    hold(fingers.current.size > 0 ? (held.current?.text.id ?? null) : null);
  };
  return (
    <div
      ref={stage}
      data-testid="video-stage"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClick={(e) => {
        if (!moved.current && !(e.target as Element).closest('[data-text]')) onTap();
      }}
      className="relative size-full touch-none overflow-hidden select-none"
    >
      {children}
      {texts.map((x) =>
        x.text.trim() ? (
          <Words
            key={x.id}
            value={x}
            video={video}
            onChange={onChange}
            onOpen={() => {
              if (!moved.current) onOpen(x.id);
            }}
          />
        ) : null,
      )}
    </div>
  );
}
