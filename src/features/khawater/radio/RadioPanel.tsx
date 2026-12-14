import { useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { pickStation, shuffleRadio, useRadio } from './player';
import { GROUP_ICON, GROUPS, STATIONS } from './stations';

/** A pushpin: filled when the station is pinned. */
function PinIcon({ on, size = 22 }: { on: boolean; size?: number }): ReactNode {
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

/**
 * «إذاعاتي»: one station at a time on a record that turns while it plays. ▶ plays, 📌 pins the
 * station, 🔀 another station, ☰ the full list (with a 📌 on every station), and the volume (a
 * quarter at first). «خواطر» opens on the pinned station; with none, a different station from
 * last time each time it opens.
 */
export function RadioPanel() {
  const { t } = useTranslation();
  const station = useRadio((s) => s.station);
  const status = useRadio((s) => s.status);
  const toggle = useRadio((s) => s.toggle);
  const blocked = useRadio((s) => s.blocked);
  const volume = useRadio((s) => s.volume);
  const setVolume = useRadio((s) => s.setVolume);
  const pinnedId = useRadio((s) => s.pinnedId);
  const togglePin = useRadio((s) => s.togglePin);
  const [list, setList] = useState(false);

  if (!station) return null;
  const pinned = pinnedId === station.id;
  const on = status === 'playing' || status === 'loading';
  const group = t(`khawater.radio.groups.${station.group}`);

  return (
    <section
      aria-label={t('khawater.radio.title')}
      className="mx-3 mt-3 overflow-hidden rounded-[24px] bg-gradient-to-b from-[#0b3d33] to-[#071f1a] px-5 pt-6 pb-5 text-white shadow-[0_10px_30px_rgb(0_40_32/0.35)]"
    >
      <div className="flex flex-col items-center text-center">
        <div
          aria-hidden
          className={cn(
            'relative grid size-40 place-items-center rounded-full bg-[radial-gradient(circle,#1d1d1d_0_28%,#0e0e0e_29%_30%,#1d1d1d_31%_44%,#0e0e0e_45%_46%,#1d1d1d_47%_60%,#0e0e0e_61%_62%,#1d1d1d_63%)] shadow-[0_8px_24px_rgb(0_0_0/0.45)]',
            status === 'playing' && 'fw-spin-slow',
          )}
        >
          <span className="grid size-16 place-items-center rounded-full bg-gradient-to-br from-[#00a884] to-[#e0b100] text-3xl">
            {GROUP_ICON[station.group]}
          </span>
        </div>

        <p className="mt-5 text-xs font-bold tracking-wide text-white/60">
          {GROUP_ICON[station.group]} {group}
          {pinned ? (
            <span className="ms-2 inline-flex items-center gap-1 rounded-full bg-[#e0b100]/20 px-2 py-0.5 text-[#ffd84d]">
              <PinIcon on size={12} />
              {t('khawater.radio.pinned')}
            </span>
          ) : null}
        </p>
        <h2 className="mt-1 text-[22px] leading-tight font-extrabold">{station.name}</h2>
        <p role="status" className="mt-2 flex h-6 items-center gap-2 text-sm text-white/75">
          {status === 'playing' ? (
            <>
              <span aria-hidden className="fw-eq flex h-4 items-end gap-[3px]">
                <span className="h-4 w-[3px] rounded-full bg-[#25d366]" />
                <span className="h-4 w-[3px] rounded-full bg-[#25d366]" />
                <span className="h-4 w-[3px] rounded-full bg-[#25d366]" />
                <span className="h-4 w-[3px] rounded-full bg-[#25d366]" />
              </span>
              {t('khawater.radio.live')}
            </>
          ) : status === 'loading' ? (
            t('khawater.radio.loading')
          ) : status === 'error' ? (
            <span className="text-[#ffb4a8]">{t('khawater.radio.error')}</span>
          ) : blocked ? (
            t('khawater.radio.touch')
          ) : (
            t('khawater.radio.ready')
          )}
        </p>
      </div>

      <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            aria-label={t('khawater.radio.list')}
            onClick={() => {
              setList(true);
            }}
            className="grid size-12 place-items-center rounded-full bg-white/10 hover:bg-white/20"
          >
            <svg aria-hidden viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
              <rect x="3" y="5" width="18" height="2.4" rx="1.2" />
              <rect x="3" y="10.8" width="18" height="2.4" rx="1.2" />
              <rect x="3" y="16.6" width="18" height="2.4" rx="1.2" />
            </svg>
          </button>
          <button
            type="button"
            aria-label={t('khawater.radio.pin')}
            aria-pressed={pinned}
            title={pinned ? t('khawater.radio.unpin') : t('khawater.radio.pin')}
            onClick={() => {
              togglePin();
            }}
            className={cn(
              'grid size-12 place-items-center rounded-full',
              pinned ? 'bg-[#e0b100] text-[#0b3d33]' : 'bg-white/10 hover:bg-white/20',
            )}
          >
            <PinIcon on={pinned} />
          </button>
        </div>
        <button
          type="button"
          aria-label={on ? t('khawater.radio.pause') : t('khawater.radio.play')}
          aria-pressed={on}
          data-radio-control
          onClick={toggle}
          className="grid size-[72px] place-items-center rounded-full bg-white text-[#0b3d33] shadow-[0_6px_20px_rgb(0_0_0/0.35)] active:scale-95"
        >
          {on ? (
            <svg aria-hidden viewBox="0 0 24 24" width="30" height="30" fill="currentColor">
              <rect x="6" y="5" width="4" height="14" rx="1.2" />
              <rect x="14" y="5" width="4" height="14" rx="1.2" />
            </svg>
          ) : (
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              width="32"
              height="32"
              fill="currentColor"
              className="translate-x-px"
            >
              <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
            </svg>
          )}
        </button>
        <div className="flex items-center justify-start">
          <button
            type="button"
            aria-label={t('khawater.radio.another')}
            data-radio-control
            onClick={shuffleRadio}
            className="grid size-12 place-items-center rounded-full bg-white/10 text-xl hover:bg-white/20"
          >
            <span aria-hidden>🔀</span>
          </button>
        </div>
      </div>

      <label dir="ltr" className="mx-auto mt-5 flex max-w-xs items-center gap-3 text-white/70">
        <span aria-hidden className="text-base">
          🔈
        </span>
        <span className="sr-only">{t('khawater.radio.volume')}</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={Math.round(volume * 100)}
          onChange={(e) => {
            setVolume(Number(e.target.value) / 100);
          }}
          className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[#25d366]"
        />
        <span aria-hidden className="text-base">
          🔊
        </span>
      </label>

      <Sheet
        open={list}
        onOpenChange={setList}
        title={t('khawater.radio.pick')}
        description={t('khawater.radio.count', { n: STATIONS.length })}
      >
        <div className="-mx-4 pb-2">
          {GROUPS.map((g) => (
            <section key={g} aria-label={t(`khawater.radio.groups.${g}`)}>
              <h3 className="sticky top-0 z-10 bg-chip px-4 py-1.5 text-xs font-extrabold text-sub">
                {GROUP_ICON[g]} {t(`khawater.radio.groups.${g}`)}
              </h3>
              <ul>
                {STATIONS.filter((s) => s.group === g).map((s) => {
                  const current = s.id === station.id;
                  const isPinned = s.id === pinnedId;
                  return (
                    <li key={s.id} className="flex items-center hover:bg-chip">
                      <button
                        type="button"
                        aria-current={current ? 'true' : undefined}
                        data-radio-control
                        onClick={() => {
                          setList(false);
                          pickStation(s);
                        }}
                        className={cn(
                          'flex h-12 min-w-0 flex-1 items-center gap-3 ps-4 text-start text-[15px] font-semibold',
                          current && 'text-brand',
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate">{s.name}</span>
                        {current && on ? (
                          <span aria-hidden className="fw-eq flex h-3.5 items-end gap-[2px]">
                            <span className="h-3.5 w-[3px] rounded-full bg-brand" />
                            <span className="h-3.5 w-[3px] rounded-full bg-brand" />
                            <span className="h-3.5 w-[3px] rounded-full bg-brand" />
                          </span>
                        ) : null}
                      </button>
                      <button
                        type="button"
                        aria-label={t('khawater.radio.pinOne', { name: s.name })}
                        aria-pressed={isPinned}
                        onClick={() => {
                          togglePin(s);
                        }}
                        className={cn(
                          'mx-2 grid size-10 shrink-0 place-items-center rounded-full',
                          isPinned ? 'bg-[#e0b100] text-[#0b3d33]' : 'text-sub hover:text-brand',
                        )}
                      >
                        <PinIcon on={isPinned} size={20} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </Sheet>
    </section>
  );
}
