import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getMyLiveRewards, pinLiveReward, showLiveDraw, startLiveDraw } from '@/api/live';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { JoinSheet } from '@/features/rewards/JoinSheet';
import { PrizeSheet } from '@/features/rewards/PrizeSheet';
import { canJoin, isDrawing } from '@/features/rewards/status';
import { useReveal, wasSeen } from '@/features/rewards/useReveal';
import { Wheel } from '@/features/rewards/Wheel';
import { formatCount } from '@/lib/format';
import { buildSegments, formatClock } from '@/lib/wheel';
import { useAdmin } from '@/state/admin';
import { useSession } from '@/state/session';
import type { Scene } from './film';
import type { LivePrizeView } from './useLivePrize';

/** «انضم» while watching. */
function JoinButton({ prize }: { prize: LivePrizeView }) {
  const { t } = useTranslation();
  const [joining, setJoining] = useState(false);
  const { item, now, balance } = prize;
  return (
    <>
      {item.status === 'drawn' ? null : item.meJoined ? (
        <span className="px-2 text-sm font-bold">{t('live.prizeIn')}</span>
      ) : !canJoin(item, now) ? null : balance < item.points ? (
        <span className="px-2 text-sm font-bold">
          {t('rewards.draw.needMore', { count: item.points - balance })}
        </span>
      ) : (
        <button
          type="button"
          onClick={() => {
            setJoining(true);
          }}
          className="h-11 shrink-0 rounded-pill bg-[#d6002b] px-4 text-sm font-extrabold text-white"
        >
          {t('live.prizeJoin', { n: formatCount(item.points) })}
        </button>
      )}
      <JoinSheet
        stay
        item={joining ? item : null}
        balance={balance}
        onClose={() => {
          setJoining(false);
        }}
      />
    </>
  );
}

function useStatus({ item, now }: LivePrizeView): string {
  const { t } = useTranslation();
  if (item.status === 'drawn')
    return item.winners.length
      ? `🏆 ${item.winners.map((w) => w.name).join('، ')}`
      : t('rewards.draw.noEntries');
  if (item.status === 'counting')
    return isDrawing(item, now)
      ? t('rewards.draw.drawingNow')
      : t('live.drawIn', { time: formatClock(Date.parse(item.drawAt ?? '') - now) });
  return t('rewards.draw.joinedOf', {
    joined: formatCount(item.joined),
    min: formatCount(item.min),
  });
}

/** The host puts the draw on the screen, or takes it off. */
function useShowDraw(id: string, refresh: () => Promise<unknown>) {
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  return useMutation({
    mutationFn: (on: boolean) => showLiveDraw(phone, id, on),
    onSuccess: () => refresh(),
    onError: (e) => {
      toastError(errorText(e));
    },
  });
}

interface Host {
  id: string;
  refresh: () => Promise<unknown>;
}

/** The prize over the video: joined with points without leaving the broadcast. */
export function PrizeOffer({
  prize,
  host,
  onOpen,
}: {
  prize: LivePrizeView;
  host?: Host;
  /** The draw is on, and this viewer made it small. */
  onOpen?: (() => void) | undefined;
}) {
  const { t } = useTranslation();
  const status = useStatus(prize);
  const late = host && prize.item.status === 'counting' && !prize.ready;
  return (
    <section
      aria-label={t('live.prize')}
      className="flex items-center gap-2 rounded-2xl bg-white p-2 ps-3 text-black"
    >
      <span aria-hidden className="text-2xl">
        🎁
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-extrabold">{prize.item.title}</p>
        <p className="truncate text-xs font-bold tabular-nums">
          {late ? t('live.drawLate') : status}
        </p>
      </div>
      {host ? (
        prize.item.status !== 'drawn' || prize.ready ? (
          <ShowButton host={host} />
        ) : null
      ) : prize.show && onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          className="h-11 shrink-0 rounded-pill bg-black px-4 text-sm font-extrabold text-white"
        >
          🎡 {t('live.drawOpen')}
        </button>
      ) : (
        <JoinButton prize={prize} />
      )}
    </section>
  );
}

/** «اسحب دلوقتي»: the admin at any time, an advertiser once enough have joined. */
function DrawNow({ prize: { item, now }, host }: { prize: LivePrizeView; host: Host }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  const isAdmin = useAdmin((s) => s.status === 'admin');
  const [asking, setAsking] = useState(false);
  const start = useMutation({
    mutationFn: () => startLiveDraw(phone, host.id),
    onSuccess: () => host.refresh(),
    onError: (e) => {
      toastError(errorText(e));
    },
  });
  const can =
    item.status === 'counting'
      ? Date.parse(item.drawAt ?? '') - now > 10_000
      : item.status === 'open' && isAdmin && item.joined > 0;
  if (!can) return null;
  return (
    <>
      <button
        type="button"
        disabled={start.isPending}
        onClick={() => {
          setAsking(true);
        }}
        className="h-11 rounded-pill bg-[#ffd54a] px-5 font-extrabold text-[#2a2000]"
      >
        🎡 {t('live.drawNow')}
      </button>
      <ConfirmSheet
        open={asking}
        title={t('live.drawNowTitle')}
        body={t('live.drawNowBody', { n: formatCount(item.joined) })}
        confirmLabel={t('live.drawNow')}
        onConfirm={() => {
          setAsking(false);
          start.mutate();
        }}
        onClose={() => {
          setAsking(false);
        }}
      />
    </>
  );
}

function ShowButton({ host }: { host: Host }) {
  const { t } = useTranslation();
  const show = useShowDraw(host.id, host.refresh);
  return (
    <button
      type="button"
      disabled={show.isPending}
      onClick={() => {
        show.mutate(true);
      }}
      className="h-11 shrink-0 rounded-pill bg-[#d6002b] px-4 text-sm font-extrabold text-white"
    >
      🎡 {t('live.drawShow')}
    </button>
  );
}

const MEDALS = ['🥇', '🥈', '🥉'];

/** The draw on the whole screen: countdown, wheel, and the winners one by one. */
export function DrawScreen({
  prize,
  host,
  onSmall,
  sceneRef,
}: {
  prize: LivePrizeView;
  host?: Host;
  /** For a viewer: the video back on the whole screen, only for them. */
  onSmall?: () => void;
  /** What the saved broadcast paints (film.ts), kept up to date while this is on the screen. */
  sceneRef?: { current: Scene | null };
}) {
  const { t } = useTranslation();
  const { item, now } = prize;
  const status = useStatus(prize);
  const segments = useMemo(
    () => buildSegments(item.wheel, t('rewards.draw.placeholder')),
    [item.wheel, t],
  );
  const { state, play } = useReveal();
  const [claim, setClaim] = useState(false);
  const show = useShowDraw(host?.id ?? '', host?.refresh ?? (() => Promise.resolve()));
  const first = item.status === 'drawn' && item.winners.length > 0 && !wasSeen(item.roundId);
  useEffect(() => {
    if (first) void play(item, segments);
  }, [first, item, segments, play]);
  // Until its spin stops, a winner's name stays off the screen.
  const winners =
    item.status !== 'drawn' ? [] : state.playing ? state.shown : first ? [] : item.winners;
  const counting = item.status === 'counting' && !isDrawing(item, now);
  const clock = counting ? formatClock(Date.parse(item.drawAt ?? '') - now) : '';
  const stage = useRef<HTMLElement>(null);
  const drawingNow = item.status === 'drawn' && item.winners.length > 0;
  const line =
    clock || (winners.length ? '🎉' : drawingNow ? t('rewards.draw.drawingNow') : status);
  useEffect(() => {
    if (!sceneRef) return;
    sceneRef.current = {
      title: item.title,
      line,
      winners: winners.map((w) => `${MEDALS[w.rank - 1] ?? String(w.rank)} ${w.name}`),
      segments,
      winnerIndex: state.winnerIndex,
      wheel: stage.current?.querySelector('[data-wheel]') ?? null,
    };
  });
  return (
    <section
      ref={stage}
      aria-label={t('live.draw')}
      className="relative flex min-h-0 flex-1 flex-col items-center gap-2 overflow-y-auto p-3 text-center [scrollbar-width:none]"
    >
      <h2 className="w-full truncate text-lg font-extrabold">🎁 {item.title}</h2>
      {counting ? (
        <p
          role="timer"
          aria-label={t('rewards.draw.countdownLabel')}
          dir="ltr"
          className="text-4xl leading-none font-extrabold tabular-nums"
        >
          {clock}
        </p>
      ) : winners.length ? null : (
        <p role="status" className="text-base font-bold">
          {line}
        </p>
      )}
      <div className="w-[min(76vw,38dvh)] shrink-0 pt-2">
        <Wheel
          segments={segments}
          rotation={state.rotation}
          durationMs={state.durationMs}
          winnerIndex={state.winnerIndex}
          label={t('rewards.draw.wheelLabel', { count: item.joined })}
        />
      </div>
      {item.status !== 'drawn' && prize.newest[0] ? (
        // A new key each time somebody joins, so the name pops again.
        <p
          key={item.joined}
          role="status"
          className="fw-pop max-w-full truncate rounded-pill bg-white/15 px-4 py-1.5 text-sm font-bold"
        >
          {t('live.drawNewest', { name: prize.newest[0], n: formatCount(item.joined) })}
        </p>
      ) : null}
      <ul aria-live="polite" aria-label={t('live.winners')} className="flex flex-col gap-1">
        {winners.map((w) => (
          <li
            key={w.rank}
            className="fw-pop rounded-pill bg-white px-4 py-1.5 text-base font-extrabold text-black"
          >
            {MEDALS[w.rank - 1] ?? w.rank} {w.name} {w.me ? t('rewards.draw.me') : ''}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {winners.some((w) => w.me) && !state.playing ? (
          <button
            type="button"
            onClick={() => {
              setClaim(true);
            }}
            className="h-11 rounded-pill bg-[#ffd54a] px-5 font-extrabold text-[#2a2000]"
          >
            {t('rewards.draw.claim')}
          </button>
        ) : null}
        {host ? <DrawNow prize={prize} host={host} /> : null}
        {host ? (
          <button
            type="button"
            disabled={show.isPending}
            onClick={() => {
              show.mutate(false);
            }}
            className="h-11 rounded-pill border border-white/60 px-4 text-sm font-bold"
          >
            {t('live.drawHide')}
          </button>
        ) : (
          <>
            <JoinButton prize={prize} />
            <button
              type="button"
              onClick={onSmall}
              className="h-11 rounded-pill border border-white/60 px-4 text-sm font-bold"
            >
              {t('live.drawSmall')}
            </button>
          </>
        )}
      </div>
      <PrizeSheet
        roundId={claim ? item.roundId : null}
        onClose={() => {
          setClaim(false);
        }}
      />
    </section>
  );
}

/** The host's own prizes, inside the sheet of what can be pinned. */
export function PrizeChoices({
  id,
  open,
  current,
  onDone,
}: {
  id: string;
  open: boolean;
  current: string | null;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  const list = useQuery({
    queryKey: ['live', 'rewards', phone],
    queryFn: () => getMyLiveRewards(phone),
    enabled: open,
  });
  const pin = useMutation({
    mutationFn: (v: string | null) => pinLiveReward(phone, id, v),
    onSuccess: onDone,
    onError: (e) => {
      toastError(errorText(e));
    },
  });
  return (
    <section aria-label={t('live.prizes')} className="flex flex-col gap-2 pb-4">
      <h3 className="font-bold">🎁 {t('live.prizes')}</h3>
      <p className="text-sm text-sub">{t('live.prizesHint')}</p>
      {(list.data ?? []).map((r) => (
        <button
          key={r.id}
          type="button"
          aria-pressed={r.id === current}
          disabled={pin.isPending}
          onClick={() => {
            pin.mutate(r.id === current ? null : r.id);
          }}
          className="flex min-h-12 items-center gap-2 rounded-chip bg-chip px-4 py-2 text-start font-bold hover:bg-chip-hover aria-pressed:ring-2 aria-pressed:ring-brand"
        >
          <span className="min-w-0 flex-1">{r.title}</span>
          <span className="shrink-0 text-xs text-sub">
            {r.id === current
              ? t('live.prizeOff')
              : r.status === 'drawn'
                ? t('live.prizeDrawn')
                : t('rewards.draw.joinedOf', {
                    joined: formatCount(r.joined),
                    min: formatCount(r.min),
                  })}
          </span>
        </button>
      ))}
      {list.data?.length ? null : (
        <p className="py-2 text-center text-sm text-sub">
          {list.isPending ? t('common.loading') : t('live.prizesNone')}
        </p>
      )}
    </section>
  );
}
