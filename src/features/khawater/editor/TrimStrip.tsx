import { useEffect, useRef, useState, type PointerEvent, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/components/ui/cn';
import { clock } from '@/lib/wheel';
import { filmstrip } from './filmstrip';
import { MAX_PART, moveTrim, type Trim } from './trim';

const FRAMES = 12;
type Part = keyof Trim | 'both';

/** The film with two gold handles, read from the right like the rest of the app. */
export function TrimStrip({
  url,
  duration,
  trim,
  onChange,
  onHold,
  head,
}: {
  url: string;
  duration: number;
  trim: Trim;
  /** `at`: the moment to show while the finger moves. */
  onChange: (t: Trim, at: number) => void;
  /** A finger took hold of it, or let go. */
  onHold: (held: boolean) => void;
  /** The line that runs with the video; the editor moves it. */
  head: Ref<HTMLSpanElement>;
}) {
  const { t } = useTranslation();
  const [frames, setFrames] = useState<(string | undefined)[]>([]);
  const bar = useRef<HTMLDivElement>(null);
  const grab = useRef<{ what: Part; x: number; from: Trim } | null>(null);

  useEffect(
    () =>
      filmstrip(url, duration, FRAMES, (i, picture) => {
        setFrames((f) => {
          const next = [...f];
          next[i] = picture;
          return next;
        });
      }),
    [url, duration],
  );

  const pct = (s: number) => `${String((s / duration) * 100)}%`;
  const change = (what: Part, to: number, from = trim) => {
    const next = moveTrim(from, what, to, duration);
    onChange(next, what === 'end' ? next.end : next.start);
  };
  const down = (what: Part, e: PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = { what, x: e.clientX, from: trim };
    onHold(true);
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const g = grab.current;
    const width = bar.current?.clientWidth ?? 0;
    if (!g || width === 0) return;
    const seconds = ((g.x - e.clientX) / width) * duration;
    change(g.what, (g.what === 'end' ? g.from.end : g.from.start) + seconds, g.from);
  };
  const up = () => {
    if (!grab.current) return;
    grab.current = null;
    onHold(false);
  };
  const grip = (what: keyof Trim) => (
    <div
      role="slider"
      tabIndex={0}
      aria-label={t(`khawater.editor.${what}`)}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(trim[what])}
      aria-valuetext={clock(trim[what])}
      onPointerDown={(e) => {
        down(what, e);
      }}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={(e) => {
        const by = { ArrowLeft: 1, ArrowUp: 1, ArrowRight: -1, ArrowDown: -1 }[e.key];
        if (!by) return;
        e.preventDefault();
        change(what, trim[what] + by);
      }}
      style={
        what === 'start'
          ? { insetInlineStart: pct(trim.start) }
          : { insetInlineEnd: pct(duration - trim.end) }
      }
      className={cn(
        "absolute -inset-y-[3px] z-10 grid w-3.5 touch-none place-items-center bg-gold after:absolute after:-inset-y-1 after:w-10 after:content-['']",
        what === 'start'
          ? '-ms-3.5 rounded-s-lg after:end-0'
          : '-me-3.5 rounded-e-lg after:start-0',
      )}
    >
      <span aria-hidden className="h-5 w-0.5 rounded-full bg-black/50" />
    </div>
  );

  return (
    <div className="flex flex-col gap-2">
      <div ref={bar} className="relative mx-3.5 h-14 select-none">
        <div aria-hidden className="flex size-full overflow-hidden rounded-lg bg-white/10">
          {Array.from({ length: FRAMES }, (_, i) =>
            frames[i] ? (
              <img
                key={i}
                src={frames[i]}
                alt=""
                draggable={false}
                className="h-full min-w-0 flex-1 object-cover"
              />
            ) : (
              <span key={i} className="flex-1" />
            ),
          )}
        </div>
        <span
          aria-hidden
          style={{ width: pct(trim.start) }}
          className="absolute inset-y-0 start-0 rounded-s-lg bg-black/65"
        />
        <span
          aria-hidden
          style={{ width: pct(duration - trim.end) }}
          className="absolute inset-y-0 end-0 rounded-e-lg bg-black/65"
        />
        <div
          data-testid="trim-part"
          onPointerDown={(e) => {
            down('both', e);
          }}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          style={{ insetInlineStart: pct(trim.start), width: pct(trim.end - trim.start) }}
          className="absolute -inset-y-[3px] touch-none border-y-[3px] border-gold"
        />
        {grip('start')}
        {grip('end')}
        <span
          ref={head}
          aria-hidden
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white"
        />
      </div>
      <p className="flex justify-between gap-3 text-xs font-bold text-white/85">
        <span>
          ⏱{' '}
          {t('khawater.editor.span', {
            n: Math.round(trim.end - trim.start),
            from: clock(trim.start),
            to: clock(trim.end),
          })}
        </span>
        <span>{t('khawater.editor.max', { n: MAX_PART })}</span>
      </p>
    </div>
  );
}
