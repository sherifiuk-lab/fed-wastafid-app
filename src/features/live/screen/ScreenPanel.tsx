import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { LiveIcon } from '../LiveIcons';
import { moveArea, pullArea, type Area, type Corner } from './area';
import type { Levels, SharedScreen } from './screen';

const FIRST: Area = { x: 0.15, y: 0.15, w: 0.7, h: 0.7 };
const CORNERS: (Corner & { name: 'tl' | 'tr' | 'bl' | 'br' })[] = [
  { name: 'tl', left: true, top: true },
  { name: 'tr', left: false, top: true },
  { name: 'bl', left: true, top: false },
  { name: 'br', left: false, top: false },
];
const PILL = 'h-11 rounded-pill px-4 text-sm font-bold';

/** What the host shares and how it sounds: open before the broadcast and all along it. */
export function ScreenPanel({
  open,
  shared,
  area,
  levels,
  onArea,
  onLevels,
  onPick,
  onCamera,
  onClose,
}: {
  open: boolean;
  shared: SharedScreen | null;
  area: Area | null;
  levels: Levels;
  onArea: (area: Area | null) => void;
  onLevels: (levels: Levels) => void;
  onPick: () => void;
  onCamera: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet
      open={open && shared !== null}
      onOpenChange={(to) => {
        if (!to) onClose();
      }}
      title={t('live.screenPanel')}
    >
      {shared ? (
        <div className="flex flex-col gap-5 pb-4">
          <fieldset>
            <legend className="mb-2 font-bold">{t('live.screenShown')}</legend>
            <div className="mb-3 flex gap-2">
              {([false, true] as const).map((part) => (
                <button
                  key={String(part)}
                  type="button"
                  aria-pressed={(area !== null) === part}
                  onClick={() => {
                    if ((area !== null) !== part) onArea(part ? FIRST : null);
                  }}
                  className={cn(
                    PILL,
                    'flex-1',
                    (area !== null) === part
                      ? 'bg-ink text-surface'
                      : 'bg-chip hover:bg-chip-hover',
                  )}
                >
                  {part ? t('live.screenPart') : t('live.screenAll')}
                </button>
              ))}
            </div>
            <Picture whole={shared.whole} area={area} onArea={onArea} />
            {area ? <p className="mt-2 text-sm text-sub">{t('live.screenPartHint')}</p> : null}
          </fieldset>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 font-bold">{t('live.screenSound')}</legend>
            <Volume
              label={t('live.screenDevice')}
              on={levels.deviceOn && shared.sound}
              value={levels.device}
              disabled={!shared.sound}
              onChange={(deviceOn, device) => {
                onLevels({ ...levels, deviceOn, device });
              }}
            />
            {shared.sound ? null : <p className="text-sm text-sub">{t('live.screenNoSound')}</p>}
            <Volume
              label={t('live.screenMic')}
              on={levels.micOn}
              value={levels.mic}
              onChange={(micOn, mic) => {
                onLevels({ ...levels, micOn, mic });
              }}
            />
          </fieldset>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onPick}
              className={cn(PILL, 'flex flex-1 items-center justify-center gap-2 bg-chip')}
            >
              <LiveIcon name="screen" size={20} />
              {t('live.screenOther')}
            </button>
            <button
              type="button"
              onClick={onCamera}
              className={cn(PILL, 'flex flex-1 items-center justify-center gap-2 bg-chip')}
            >
              <LiveIcon name="flip" size={20} />
              {t('live.screenToCamera')}
            </button>
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}

function Volume({
  label,
  on,
  value,
  disabled = false,
  onChange,
}: {
  label: string;
  on: boolean;
  value: number;
  disabled?: boolean;
  onChange: (on: boolean, value: number) => void;
}) {
  const { t } = useTranslation();
  const percent = Math.round(value * 100);
  return (
    <div className="flex min-h-11 items-center gap-3">
      <label className="flex w-36 shrink-0 items-center gap-2 text-sm font-semibold">
        <input
          type="checkbox"
          checked={on}
          disabled={disabled}
          onChange={(e) => {
            // Turned on at zero it would still be silent.
            onChange(e.target.checked, value || 1);
          }}
          className="size-5 shrink-0"
        />
        {label}
      </label>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={percent}
        disabled={disabled || !on}
        aria-label={t('live.screenVolume', { name: label })}
        onChange={(e) => {
          onChange(on, Number(e.target.value) / 100);
        }}
        className="h-11 min-w-0 flex-1 disabled:opacity-40"
      />
      <span className="w-12 shrink-0 text-end text-sm tabular-nums" aria-hidden>
        {on ? `${String(percent)}%` : '–'}
      </span>
    </div>
  );
}

/** The whole screen with a box over the part that goes out: drag it, or pull a corner. */
function Picture({
  whole,
  area,
  onArea,
}: {
  whole: MediaStream;
  area: Area | null;
  onArea: (area: Area) => void;
}) {
  const { t } = useTranslation();
  const video = useRef<HTMLVideoElement>(null);
  // Follows the finger; it goes out only once the finger is up.
  const [moving, setMoving] = useState<Area | null>(null);
  const [from, setFrom] = useState<{
    x: number;
    y: number;
    area: Area;
    corner: Corner | null;
  } | null>(null);
  useEffect(() => {
    if (video.current) video.current.srcObject = whole;
  }, [whole]);
  const shown = moving ?? area;

  const down = (corner: Corner | null) => (e: PointerEvent) => {
    if (!area) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setFrom({ x: e.clientX, y: e.clientY, area, corner });
  };
  const move = (e: PointerEvent) => {
    const size = e.currentTarget.closest('[data-whole]')?.getBoundingClientRect();
    if (!from || !size) return;
    e.stopPropagation();
    const dx = (e.clientX - from.x) / size.width;
    const dy = (e.clientY - from.y) / size.height;
    setMoving(from.corner ? pullArea(from.area, from.corner, dx, dy) : moveArea(from.area, dx, dy));
  };
  const up = (e: PointerEvent) => {
    if (!from) return;
    e.stopPropagation();
    setFrom(null);
    if (moving) onArea(moving);
    setMoving(null);
  };
  const keys = (corner: Corner | null) => (e: KeyboardEvent) => {
    const step = {
      ArrowLeft: [-0.05, 0],
      ArrowRight: [0.05, 0],
      ArrowUp: [0, -0.05],
      ArrowDown: [0, 0.05],
    }[e.key];
    if (!step || !area) return;
    e.preventDefault();
    e.stopPropagation();
    const [dx = 0, dy = 0] = step;
    onArea(corner ? pullArea(area, corner, dx, dy) : moveArea(area, dx, dy));
  };
  const hold = (corner: Corner | null) => ({
    onPointerDown: down(corner),
    onPointerMove: move,
    onPointerUp: up,
    onPointerCancel: up,
    onKeyDown: keys(corner),
  });
  return (
    <div
      data-whole
      dir="ltr"
      className="relative mx-auto w-fit touch-none overflow-hidden rounded-lg bg-black"
    >
      <video
        ref={video}
        autoPlay
        muted
        playsInline
        aria-label={t('live.screenWhole')}
        className="block max-h-[38dvh] max-w-full"
      />
      {shown ? (
        <div
          className="absolute border-2 border-[#f2b100] shadow-[0_0_0_9999px_rgb(0_0_0/0.6)]"
          style={{
            left: `${String(shown.x * 100)}%`,
            top: `${String(shown.y * 100)}%`,
            width: `${String(shown.w * 100)}%`,
            height: `${String(shown.h * 100)}%`,
          }}
        >
          <button
            type="button"
            aria-label={t('live.screenBox')}
            className="absolute inset-0 cursor-move touch-none"
            {...hold(null)}
          />
          {CORNERS.map((c) => (
            <button
              key={c.name}
              type="button"
              aria-label={t(`live.screenCorner.${c.name}`)}
              className={cn(
                'absolute grid size-8 touch-none place-items-center',
                c.left ? '-left-2' : '-right-2',
                c.top ? '-top-2' : '-bottom-2',
                c.left === c.top ? 'cursor-nwse-resize' : 'cursor-nesw-resize',
              )}
              {...hold(c)}
            >
              <span
                aria-hidden
                className="size-4 rounded-full border-2 border-white bg-[#f2b100]"
              />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
