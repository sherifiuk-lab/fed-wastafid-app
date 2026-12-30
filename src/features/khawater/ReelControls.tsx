import { useTranslation } from 'react-i18next';
import { clock } from './clock';

const round =
  'pointer-events-auto grid place-items-center rounded-full bg-black/45 text-white backdrop-blur-sm active:scale-90 transition-transform';

/** In the middle of a reel after a tap: ten seconds back, play or pause, ten seconds on. */
export function ReelButtons({
  paused,
  onPause,
  onSkip,
}: {
  paused: boolean;
  onPause: () => void;
  onSkip: (seconds: number) => void;
}) {
  const { t } = useTranslation();
  // Left is back and right is on, in every language: as on every player.
  return (
    <div
      dir="ltr"
      className="fw-fade-in pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 items-center justify-center gap-5"
    >
      <button
        type="button"
        aria-label={t('khawater.reel.back10')}
        onClick={() => {
          onSkip(-10);
        }}
        className={`${round} size-14`}
      >
        <Skip />
      </button>
      <button
        type="button"
        aria-label={paused ? t('khawater.reel.play') : t('khawater.reel.pause')}
        onClick={onPause}
        className={`${round} size-20`}
      >
        <svg aria-hidden viewBox="0 0 24 24" width="38" height="38" fill="white">
          {paused ? (
            <path d="M8 4.8v14.4c0 .8.9 1.3 1.6.9l11.3-7.2c.6-.4.6-1.3 0-1.7L9.6 3.9C8.9 3.5 8 4 8 4.8Z" />
          ) : (
            <path d="M7 4h3.2v16H7zM13.8 4H17v16h-3.2z" />
          )}
        </svg>
      </button>
      <button
        type="button"
        aria-label={t('khawater.reel.on10')}
        onClick={() => {
          onSkip(10);
        }}
        className={`${round} size-14`}
      >
        <Skip on />
      </button>
    </div>
  );
}

/** A turning arrow around «10»; `on`: clockwise. */
function Skip({ on = false }: { on?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width="34" height="34" fill="none">
      <g
        transform={on ? 'matrix(-1 0 0 1 24 0)' : undefined}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M5.2 8A8.5 8.5 0 1 1 3.5 13" />
        <path d="M4.6 3.6 5 8.2l4.5-.5" />
      </g>
      <text x="12" y="16.1" textAnchor="middle" fontSize="8" fontWeight="800" fill="currentColor">
        10
      </text>
    </svg>
  );
}

/** Along the bottom: how far it is, drag to go anywhere, and how long it is. */
export function ReelBar({
  at,
  length,
  onSeek,
}: {
  at: number;
  /** 0 = not known (yet): only the time played shows. */
  length: number;
  onSeek: (seconds: number) => void;
}) {
  const { t } = useTranslation();
  const done = length > 0 ? Math.min(100, (at / length) * 100) : 0;
  return (
    <div
      dir="ltr"
      className="absolute inset-x-0 bottom-[env(safe-area-inset-bottom)] flex h-9 items-center gap-3 px-4"
    >
      <input
        type="range"
        min={0}
        max={length || 1}
        step={0.1}
        value={Math.min(at, length)}
        disabled={length === 0}
        aria-label={t('khawater.reel.seek')}
        aria-valuetext={`${clock(at)} / ${clock(length)}`}
        onChange={(e) => {
          onSeek(Number(e.target.value));
        }}
        className="fw-seek h-9 min-w-0 flex-1 touch-none"
        style={{
          backgroundImage: `linear-gradient(to right, #fff ${String(done)}%, rgb(255 255 255 / 0.35) ${String(done)}%)`,
        }}
      />
      <span className="shrink-0 text-[12.5px] font-bold tabular-nums drop-shadow">
        {length > 0 ? `${clock(at)} / ${clock(length)}` : clock(at)}
      </span>
    </div>
  );
}
