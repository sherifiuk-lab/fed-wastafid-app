import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getSounds, SOUND_CATEGORIES, type Sound, type SoundCategory } from '@/api/sounds';
import { cn } from '@/components/ui/cn';
import { clock } from '@/lib/wheel';

export interface Volumes {
  /** 0 to 100. */
  video: number;
  sound: number;
}

/** «🎵 أضف صوت»: the list, and how loud each of the two sounds is. */
export function SoundPanel({
  chosen,
  loading,
  playing,
  volumes,
  onChoose,
  onToggle,
  onVolumes,
  onDone,
}: {
  chosen: Sound | null;
  loading: boolean;
  playing: boolean;
  volumes: Volumes;
  onChoose: (s: Sound | null) => void;
  /** Play or pause the chosen one. */
  onToggle: () => void;
  onVolumes: (v: Volumes) => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [only, setOnly] = useState<SoundCategory | null>(null);
  const q = useQuery({ queryKey: ['sounds'], queryFn: getSounds, staleTime: 10 * 60_000 });
  // No chip for a kind that has nothing in it yet.
  const kinds = SOUND_CATEGORIES.filter((c) => q.data?.some((s) => s.category === c));
  const list = (q.data ?? []).filter((s) => !only || s.category === only);
  return (
    <section
      aria-label={t('khawater.editor.sound')}
      className="flex flex-col gap-3 rounded-t-sheet bg-[#0a352f] px-4 pt-4 pb-[max(16px,env(safe-area-inset-bottom))]"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-extrabold">🎵 {t('khawater.editor.sound')}</h3>
        {chosen ? (
          <button
            type="button"
            onClick={() => {
              onChoose(null);
            }}
            className="h-9 rounded-pill bg-[#124a40] px-3.5 text-xs font-bold"
          >
            {t('khawater.editor.noSound')}
          </button>
        ) : null}
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4">
        {[null, ...kinds].map((c) => (
          <button
            key={c ?? 'all'}
            type="button"
            aria-pressed={only === c}
            onClick={() => {
              setOnly(c);
            }}
            className={cn(
              'h-9 shrink-0 rounded-pill px-3.5 text-sm font-bold',
              only === c ? 'bg-white text-[#06201b]' : 'bg-[#124a40]',
            )}
          >
            {t(`khawater.editor.kinds.${c ?? 'all'}`)}
          </button>
        ))}
      </div>
      <ul className="-mx-2 h-[26dvh] overflow-y-auto" tabIndex={0}>
        {q.isError || (q.data && list.length === 0) ? (
          <li className="py-8 text-center text-sm text-white/75">
            {t(q.isError ? 'khawater.editor.soundsFailed' : 'khawater.editor.noSounds')}
          </li>
        ) : null}
        {list.map((s) => {
          const on = chosen?.id === s.id;
          return (
            <li key={s.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => {
                  if (on) onToggle();
                  else onChoose(s);
                }}
                className={cn(
                  'flex w-full items-center gap-3 rounded-2xl p-2 text-start',
                  on && 'bg-[#124a40]',
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    'grid size-10 shrink-0 place-items-center rounded-full bg-[#00826a] text-sm',
                    on && loading && 'animate-pulse',
                  )}
                >
                  {on && playing ? '❚❚' : '▶'}
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-sm" dir="auto">
                    {s.title}
                  </b>
                  <span className="block truncate text-xs text-white/75">
                    {s.artist || t(`khawater.editor.kinds.${s.category}`)} ·{' '}
                    {clock(s.duration_ms / 1000)}
                  </span>
                  {on && s.credit ? (
                    <span className="block text-xs text-white/75">
                      <bdi>{s.credit}</bdi>
                    </span>
                  ) : null}
                </span>
                {on ? (
                  <span aria-hidden className="px-2 font-extrabold text-[#63f2b4]">
                    ✓
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
        {list.length > 0 ? (
          <li className="py-3 text-center">
            <a
              href="https://rontab.com/sounds/"
              target="_blank"
              rel="noreferrer"
              className="text-xs text-white/75 underline"
            >
              {t('khawater.editor.credits')}
            </a>
          </li>
        ) : null}
      </ul>
      {(['video', 'sound'] as const).map((k) => (
        <label key={k} className="flex items-center gap-3 text-sm font-bold">
          <span className="w-24 shrink-0">{t(`khawater.editor.volume.${k}`)}</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={volumes[k]}
            disabled={k === 'sound' && !chosen}
            onChange={(e) => {
              onVolumes({ ...volumes, [k]: Number(e.target.value) });
            }}
            className="h-9 min-w-0 flex-1 accent-gold disabled:opacity-40"
          />
          <span aria-hidden className="w-8 text-end tabular-nums">
            {volumes[k]}
          </span>
        </label>
      ))}
      <button
        type="button"
        onClick={onDone}
        className="h-12 rounded-pill bg-[#00826a] text-base font-extrabold"
      >
        {t('khawater.editor.done')}
      </button>
    </section>
  );
}
