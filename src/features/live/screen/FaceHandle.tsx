import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/components/ui/cn';
import { BIGGEST, bubbleBox, moveBubble, sizeBubble, SMALLEST, type Bubble } from './bubble';

const STEP = 0.04;
/** Less than this is a tap. */
const TAP = 6;

/**
 * Over the face in the picture: drags it. Its parent is exactly as big as the picture that goes
 * out; `ratio` is that picture's width over its height.
 */
export function FaceHandle({
  bubble,
  ratio,
  filled = false,
  onChange,
  onTap,
}: {
  bubble: Bubble;
  ratio: number;
  /** Where the picture under it has no face of its own. */
  filled?: boolean;
  onChange: (bubble: Bubble) => void;
  onTap?: () => void;
}) {
  const { t } = useTranslation();
  const [from, setFrom] = useState<{ x: number; y: number; bubble: Bubble; far: boolean } | null>(
    null,
  );
  const box = bubbleBox(bubble, ratio, 1);
  const move = (e: PointerEvent) => {
    const size = e.currentTarget.parentElement?.getBoundingClientRect();
    if (!from || !size) return;
    e.stopPropagation();
    const dx = e.clientX - from.x;
    const dy = e.clientY - from.y;
    const far = from.far || Math.hypot(dx, dy) > TAP;
    if (!far) return;
    if (!from.far) setFrom({ ...from, far });
    onChange(moveBubble(from.bubble, dx, dy, size.width, size.height));
  };
  const keys = (e: KeyboardEvent) => {
    const step = {
      ArrowLeft: [-STEP, 0],
      ArrowRight: [STEP, 0],
      ArrowUp: [0, -STEP],
      ArrowDown: [0, STEP],
    }[e.key];
    if (!step) return;
    e.preventDefault();
    const [dx = 0, dy = 0] = step;
    onChange(moveBubble(bubble, dx * ratio, dy, ratio, 1));
  };
  return (
    <button
      type="button"
      aria-label={t('live.faceMove')}
      onPointerDown={(e) => {
        // Not a swipe of the comments.
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        setFrom({ x: e.clientX, y: e.clientY, bubble, far: false });
      }}
      onPointerMove={move}
      onPointerUp={(e) => {
        e.stopPropagation();
        if (from && !from.far) onTap?.();
        setFrom(null);
      }}
      onPointerCancel={() => {
        setFrom(null);
      }}
      onClick={(e) => {
        // The keyboard's own tap; a finger's was told above.
        if (e.detail === 0) onTap?.();
      }}
      onKeyDown={keys}
      style={{
        left: `${String((box.x / ratio) * 100)}%`,
        top: `${String(box.y * 100)}%`,
        width: `${String((box.side / ratio) * 100)}%`,
        height: `${String(box.side * 100)}%`,
      }}
      className={cn(
        'pointer-events-auto absolute cursor-move touch-none',
        bubble.shape === 'circle' ? 'rounded-full' : 'rounded-[16%]',
        filled && 'grid place-items-center border-2 border-white bg-[#2a4d47] text-white',
        from && 'ring-3 ring-[#f2b100]',
      )}
    >
      {filled ? (
        <svg aria-hidden viewBox="0 0 24 24" className="size-3/5" fill="currentColor">
          <path d="M12 4a4 4 0 110 8 4 4 0 010-8zM4 21c0-5 4-7 8-7s8 2 8 7z" />
        </svg>
      ) : null}
    </button>
  );
}

const PICK = 'flex h-11 flex-1 items-center justify-center gap-2 rounded-pill text-sm font-bold';

/** A circle or a square, and how big. */
export function FaceLook({
  bubble,
  ratio,
  onChange,
  children,
}: {
  bubble: Bubble;
  ratio: number;
  onChange: (bubble: Bubble) => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        {(['circle', 'square'] as const).map((shape) => (
          <button
            key={shape}
            type="button"
            aria-pressed={bubble.shape === shape}
            onClick={() => {
              onChange({ ...bubble, shape });
            }}
            className={cn(
              PICK,
              bubble.shape === shape ? 'bg-white text-[#0f2420]' : 'bg-[#2a4d47] text-white',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'size-4 border-2 border-current',
                shape === 'circle' ? 'rounded-full' : 'rounded-[4px]',
              )}
            />
            {shape === 'circle' ? t('live.faceCircle') : t('live.faceSquare')}
          </button>
        ))}
        {children}
      </div>
      <label className="flex h-11 items-center gap-3 text-sm font-semibold">
        {t('live.faceSize')}
        <input
          type="range"
          min={SMALLEST * 100}
          max={BIGGEST * 100}
          value={Math.round(bubble.size * 100)}
          onChange={(e) => {
            onChange(sizeBubble(bubble, Number(e.target.value) / 100, ratio, 1));
          }}
          className="h-11 min-w-0 flex-1 accent-[#f2b100]"
        />
      </label>
    </div>
  );
}
