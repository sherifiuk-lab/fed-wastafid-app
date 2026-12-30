import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { cn } from '@/components/ui/cn';
import { useNotifications } from '@/features/notifications/queries';
import { money } from '@/features/wallet/money';
import { useBudgetBoard } from '@/features/wallet/queries';
import { HomeIcon } from './homeBits';
import { useRadio } from './radio/player';

const BUTTON = 'mt-1 flex flex-col items-center gap-1.5 transition-transform active:scale-95';
const NAME = 'text-[13px] leading-5 font-bold';
const SIDE = 86;

/** The month's money: the lit part of the ring is what is left. */
function Ring({ share, children }: { share: number; children: ReactNode }) {
  const r = 45.5;
  const around = 2 * Math.PI * r;
  return (
    <span className="relative grid place-items-center" style={{ width: SIDE, height: SIDE }}>
      <svg
        aria-hidden
        viewBox="0 0 100 100"
        className="absolute inset-0 -rotate-90"
        fill="none"
        strokeWidth="9"
      >
        <circle cx="50" cy="50" r={r} stroke="#f2b100" strokeOpacity=".2" />
        {share > 0 ? (
          <circle
            cx="50"
            cy="50"
            r={r}
            stroke="#ffc933"
            strokeLinecap="round"
            strokeDasharray={`${String(around * share)} ${String(around)}`}
          />
        ) : null}
      </svg>
      {children}
    </span>
  );
}

/** A record that turns while the radio is on. */
function Disc({ on }: { on: boolean }) {
  return (
    <span className="relative grid size-[104px] place-items-center rounded-full shadow-[0_10px_24px_rgb(0_0_0/0.45)]">
      <span aria-hidden className={cn('fw-disc absolute inset-0 rounded-full', on && 'fw-turn')} />
      <span className="relative grid size-12 place-items-center rounded-full bg-gradient-to-br from-air to-[#0c8a70] text-stage">
        {on ? (
          <span aria-hidden className="fw-eq flex h-4 items-end gap-[3px]">
            <span className="h-2.5 w-1 bg-current" />
            <span className="h-4 w-1 bg-current" />
            <span className="h-3 w-1 bg-current" />
          </span>
        ) : (
          <svg aria-hidden viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
            <path d="M8 5.500v13l11-6.500z" />
          </svg>
        )}
      </span>
    </span>
  );
}

/**
 * Under the numbers on «الرئيسية»: the budget, the radio and my notifications. Each shows its own
 * state: how much is left, the station on air, how many are new.
 */
export function HomeButtons({ radioOpen }: { radioOpen: boolean }) {
  const { t } = useTranslation();
  const board = useBudgetBoard().data;
  const unread = useNotifications().data?.unread ?? 0;
  const on = useRadio((s) => s.status === 'playing' || s.status === 'loading');
  const station = useRadio((s) => s.station);
  const toggle = useRadio((s) => s.toggle);
  const share = board?.budget ? Math.min(1, Math.max(0, board.left / board.budget)) : 0;
  return (
    <div
      role="toolbar"
      aria-label={t('khawater.home.buttons')}
      className="mx-auto grid max-w-md grid-cols-[1fr_auto_1fr] items-start justify-items-center px-3 pb-7"
    >
      <Link to="/budget" className={BUTTON}>
        <Ring share={share}>
          {board ? (
            <span className="text-center">
              <span className="block text-[17px] leading-5 font-extrabold text-[#ffd257] tabular-nums">
                {money(board.left)}
              </span>
              <span className="block text-[11px] leading-4 text-mint">
                {t('khawater.home.pounds')}
              </span>
            </span>
          ) : (
            <span aria-hidden className="text-2xl">
              💰
            </span>
          )}
        </Ring>
        <span className={NAME}>{t('budget.tab')}</span>
      </Link>

      <div className="relative">
        <Link
          to={radioOpen ? '/khawater' : '/khawater?show=radio'}
          aria-label={t('khawater.radio.tab')}
          aria-current={radioOpen ? 'true' : undefined}
          className="flex flex-col items-center gap-1.5 transition-transform active:scale-95"
        >
          <span className={cn('rounded-full p-1.5', radioOpen ? 'bg-air' : 'bg-white/10')}>
            <Disc on={on} />
          </span>
          <span className={cn(NAME, 'max-w-28 truncate')}>
            {on && station ? station.name : t('khawater.radio.tab')}
          </span>
        </Link>
        {/* Sound on or off without leaving the posts. */}
        <button
          type="button"
          data-radio-control
          aria-pressed={on}
          aria-label={on ? t('khawater.radio.mute') : t('khawater.radio.unmute')}
          onClick={toggle}
          className="absolute -start-1 -top-1 grid size-10 place-items-center rounded-full border-[3px] border-[#0a4035] bg-[#17604f] text-white hover:bg-[#1f7462]"
        >
          <HomeIcon name={on ? 'sound' : 'quiet'} size={19} />
        </button>
      </div>

      <Link
        to="/notifications"
        aria-label={
          unread > 0 ? t('notifications.unreadTab', { count: unread }) : t('notifications.title')
        }
        className={BUTTON}
      >
        <span
          className={cn(
            'relative grid place-items-center rounded-full text-white',
            unread > 0
              ? 'bg-[radial-gradient(circle_at_35%_25%,#ff4767,#c10a30_60%,#8f0a26)]'
              : 'bg-white/10',
          )}
          style={{ width: SIDE, height: SIDE }}
        >
          <HomeIcon name="bell" size={40} />
          {unread > 0 ? (
            <span
              aria-hidden
              className="absolute -end-1 -top-0.5 grid h-7 min-w-7 place-items-center rounded-full border-[3px] border-[#0a4035] bg-white px-1 text-[13px] font-extrabold text-[#a8001f] tabular-nums"
            >
              {unread > 99 ? '99+' : unread}
            </span>
          ) : null}
        </span>
        <span className={NAME}>{t('notifications.title')}</span>
      </Link>
    </div>
  );
}
