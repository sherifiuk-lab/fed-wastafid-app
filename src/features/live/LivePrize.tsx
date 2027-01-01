import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  drawLiveAgain,
  getMyLiveRewards,
  pinLiveReward,
  showLiveDraw,
  startLiveDraw,
} from '@/api/live';
import { getDrawParticipants, type DrawItem } from '@/api/draws';
import { Avatar } from '@/components/ui/Avatar';
import { cn } from '@/components/ui/cn';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { JoinSheet } from '@/features/rewards/JoinSheet';
import { LiveOnlyChip } from '@/features/rewards/JoinWhere';
import { PrizeSheet } from '@/features/rewards/PrizeSheet';
import { canJoin, isDrawing, isFull } from '@/features/rewards/status';
import { useReveal, wasSeen } from '@/features/rewards/useReveal';
import { Wheel } from '@/features/rewards/Wheel';
import { formatCount } from '@/lib/format';
import { buildSegments, formatClock, openSegments, slicePath, type Segment } from '@/lib/wheel';
import { useSession } from '@/state/session';
import type { Scene } from './film';
import { LiveBadge, Ring } from './LiveBadge';
import { LiveIcon } from './LiveIcons';
import type { LivePrizeView } from './useLivePrize';

/** What this viewer can do about the prize now: join, or the reason they can't. */
function useJoin({ item, now, balance }: LivePrizeView): { can: boolean; note: string } {
  const { t } = useTranslation();
  if (item.status === 'drawn') return { can: false, note: '' };
  if (item.meJoined) return { can: false, note: t('live.prizeIn') };
  if (isFull(item, now)) return { can: false, note: t('live.prizeFull') };
  if (!canJoin(item, now)) return { can: false, note: '' };
  if (balance < item.points)
    return { can: false, note: t('live.needMore', { n: formatCount(item.points - balance) }) };
  return { can: true, note: '' };
}

function Join({
  prize,
  open,
  onClose,
}: {
  prize: LivePrizeView;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <JoinSheet
      stay
      item={open ? prize.item : null}
      balance={prize.balance}
      onClose={onClose}
      art={<StillWheel prize={prize} className="max-w-32" />}
    />
  );
}

/** «انضم» under the big wheel. */
function JoinButton({ prize }: { prize: LivePrizeView }) {
  const { t } = useTranslation();
  const [joining, setJoining] = useState(false);
  const { can, note } = useJoin(prize);
  return (
    <>
      {can ? (
        <button
          type="button"
          onClick={() => {
            setJoining(true);
          }}
          className="h-14 w-full shrink-0 rounded-pill bg-[#d6002b] text-lg font-bold text-white"
        >
          {t('live.prizeJoin', { n: formatCount(prize.item.points) })}
        </button>
      ) : note ? (
        <p className="font-bold text-mint">{note}</p>
      ) : null}
      <Join
        prize={prize}
        open={joining}
        onClose={() => {
          setJoining(false);
        }}
      />
    </>
  );
}

/** Who is in, and while the round is open the places left for others. */
function useSegments({ item }: LivePrizeView) {
  const { t } = useTranslation();
  return useMemo(
    () =>
      item.status === 'open'
        ? openSegments(item.wheel, item.min - item.joined, t('live.placeFree'))
        : buildSegments(item.wheel, t('rewards.draw.placeholder')),
    [item.status, item.wheel, item.min, item.joined, t],
  );
}

/** The wheel as a picture: beside the video, and in the sheet that joins it. */
function StillWheel({ prize, className }: { prize: LivePrizeView; className: string }) {
  const { t } = useTranslation();
  const segments = useSegments(prize);
  return (
    <Wheel
      segments={segments}
      rotation={20}
      durationMs={0}
      winnerIndex={null}
      pointer={false}
      label={t('rewards.draw.wheelLabel', { count: prize.item.joined })}
      className={className}
      hub={
        <span className="absolute top-[34%] left-[34%] grid size-[32%] place-items-center rounded-full bg-white text-[#008069]">
          <LiveIcon name="gift" size={26} />
        </span>
      }
    />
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
  /** The prize may have its second round. */
  again?: boolean;
}

/** Half the wheel at the edge of the video: it fills up while they watch, and a tap opens it. */
export function PrizeOffer({
  prize,
  host,
  onOpen,
}: {
  prize: LivePrizeView;
  host?: Host;
  /** For a viewer: the wheel on the whole screen, for them alone. */
  onOpen?: (() => void) | undefined;
}) {
  const { t } = useTranslation();
  const status = useStatus(prize);
  const { can, note } = useJoin(prize);
  const show = useShowDraw(host?.id ?? '', host?.refresh ?? (() => Promise.resolve()));
  const [joining, setJoining] = useState(false);
  const { item } = prize;
  const late = host && item.status === 'counting' && !prize.ready;
  const act = host
    ? item.status !== 'drawn' || prize.ready
      ? {
          label: t('live.drawShow'),
          run: () => {
            show.mutate(true);
          },
        }
      : null
    : prize.show && onOpen
      ? { label: t('live.drawOpen'), run: onOpen }
      : can
        ? {
            label: t('live.prizeJoin', { n: formatCount(item.points) }),
            run: () => {
              setJoining(true);
            },
          }
        : null;
  const wheel = (
    <span className="fw-room-wheel relative block h-[min(152px,20dvh)] w-[min(76px,10dvh)] overflow-hidden">
      <span className="absolute top-0 right-0 w-[min(152px,20dvh)]">
        <StillWheel prize={prize} className="" />
      </span>
      {host ? null : (
        <span className="absolute end-1 bottom-1 grid size-7 place-items-center rounded-full bg-stage text-white">
          <LiveIcon name="expand" size={16} />
        </span>
      )}
    </span>
  );
  const card = (
    <span className="me-2.5 block max-w-full rounded-2xl bg-stage/85 px-3 py-1.5 text-end text-xs leading-normal">
      <span className="block truncate font-bold text-[#ffe08a]">{item.title}</span>
      <span className="block truncate font-semibold tabular-nums">
        {late ? t('live.drawLate') : status}
      </span>
      {!host && !act && note ? <span className="block font-semibold text-mint">{note}</span> : null}
    </span>
  );
  return (
    <section
      aria-label={t('live.prize')}
      className="pointer-events-auto flex w-36 flex-col items-end gap-1.5"
    >
      {!host && onOpen && !prize.show ? (
        <button
          type="button"
          onClick={onOpen}
          className="flex max-w-full flex-col items-end gap-1.5"
        >
          {wheel}
          {card}
          <span className="sr-only">{t('live.drawOpen')}</span>
        </button>
      ) : act ? (
        // The button under it says the same in words.
        <button type="button" tabIndex={-1} aria-hidden disabled={show.isPending} onClick={act.run}>
          {wheel}
        </button>
      ) : (
        wheel
      )}
      {!host && onOpen && !prize.show ? null : card}
      {act ? (
        <button
          type="button"
          disabled={show.isPending}
          onClick={act.run}
          className={cn(
            'me-2.5 h-11 rounded-pill px-4 text-sm font-bold whitespace-nowrap',
            host || prize.show ? 'bg-[#f2b100] text-[#2a2000]' : 'bg-[#d6002b] text-white',
          )}
        >
          {act.label}
        </button>
      ) : null}
      <Join
        prize={prize}
        open={joining}
        onClose={() => {
          setJoining(false);
        }}
      />
    </section>
  );
}

/** «اسحب دلوقتي»: the admin at any time, an advertiser once enough have joined. */
function DrawNow({ prize: { item, now }, host }: { prize: LivePrizeView; host: Host }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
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
      : item.status === 'open' && item.joined > 0;
  if (!can) return null;
  return (
    <>
      <p className="order-last text-xs text-mint">{t('live.drawNowHint')}</p>
      <button
        type="button"
        disabled={start.isPending}
        onClick={() => {
          setAsking(true);
        }}
        className="h-14 w-full shrink-0 rounded-pill bg-[#f2b100] text-lg font-bold text-[#2a2000]"
      >
        {t('live.drawNow')}
      </button>
      <ConfirmSheet
        open={asking}
        title={t('live.drawNowTitle')}
        body={t(item.status === 'open' ? 'live.drawNowEarly' : 'live.drawNowBody', {
          n: formatCount(item.joined),
          min: formatCount(item.min),
        })}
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

/** «جولة تانية للكل», once the winner is known. */
function DrawAgain({ host }: { host: Host }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  const [asking, setAsking] = useState(false);
  const start = useMutation({
    mutationFn: () => drawLiveAgain(phone, host.id),
    onSuccess: () => host.refresh(),
    onError: (e) => {
      toastError(errorText(e));
    },
  });
  if (!host.again) return null;
  return (
    <>
      <button
        type="button"
        disabled={start.isPending}
        onClick={() => {
          setAsking(true);
        }}
        className="h-14 w-full shrink-0 rounded-pill bg-[#0f2420] text-lg font-bold text-white short:shrink"
      >
        {t('live.second')}
      </button>
      <ConfirmSheet
        open={asking}
        title={t('live.secondTitle')}
        body={t('live.secondBody')}
        confirmLabel={t('live.secondGo')}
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

const MEDALS = ['🥇', '🥈', '🥉'];

/** The draw on the whole screen: countdown, wheel, and the winners one by one. */
export function DrawScreen({
  prize,
  host,
  viewers,
  second = false,
  onSmall,
  sceneRef,
}: {
  prize: LivePrizeView;
  viewers: number;
  second?: boolean | undefined;
  host?: Host;
  /** For a viewer: the wheel back to the side, only for them. */
  onSmall?: () => void;
  /** What the saved broadcast paints (film.ts), kept up to date while this is on the screen. */
  sceneRef?: { current: Scene | null };
}) {
  const { t } = useTranslation();
  const { item, now } = prize;
  const status = useStatus(prize);
  const segments = useSegments(prize);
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
  // Every phone counts the last ten seconds out loud, so to speak.
  const last = counting ? Math.ceil((Date.parse(item.drawAt ?? '') - now) / 1000) : 0;
  const won = winners.length > 0 && !state.playing;
  // A second round starts with a clean wheel.
  const winnerIndex = item.status === 'drawn' ? state.winnerIndex : null;
  const line = clock || (winners.length ? '🎉' : drawingNow ? t('live.spinning') : status);
  useEffect(() => {
    if (!sceneRef) return;
    sceneRef.current = {
      title: item.title,
      line,
      winners: winners.map((w) => `${MEDALS[w.rank - 1] ?? String(w.rank)} ${w.name}`),
      segments,
      winnerIndex,
      wheel: stage.current?.querySelector('[data-wheel]') ?? null,
      rotation: state.rotation,
    };
  });
  const leave = host ? (
    <button
      type="button"
      disabled={show.isPending}
      onClick={() => {
        show.mutate(false);
      }}
      className={cn(
        'h-12 w-full rounded-pill font-bold',
        won ? 'bg-white text-[#0f2420]' : 'bg-white/15 text-white',
      )}
    >
      {t('live.drawHide')}
    </button>
  ) : won ? (
    <button
      type="button"
      onClick={onSmall}
      className="h-12 w-full rounded-pill bg-white font-bold text-[#0f2420]"
    >
      {t('live.drawSmall')}
    </button>
  ) : null;
  return (
    <section
      ref={stage}
      aria-label={t('live.draw')}
      className="order-1 flex min-h-0 flex-1 flex-col items-center text-center"
    >
      <div
        className={cn(
          'relative flex w-full shrink-0 flex-col justify-between px-4 pt-[calc(env(safe-area-inset-top)+12px)]',
          won ? 'pb-2' : 'h-(--wheel-top) pb-4',
        )}
      >
        <div className={cn('flex min-h-14 items-center gap-3', won && 'ps-16')}>
          <div className="min-w-0 flex-1 text-start">
            <h2 className="line-clamp-2 text-base leading-tight font-extrabold">
              {second && !won ? t('live.secondOf', { title: item.title }) : item.title}
            </h2>
            {won ? null : (
              <p className="truncate text-sm text-mint tabular-nums">
                {t('rewards.draw.joinedOf', {
                  joined: formatCount(item.joined),
                  min: formatCount(item.min),
                })}
              </p>
            )}
          </div>
          <LiveBadge viewers={viewers} />
          {!host && !won ? (
            <button
              type="button"
              aria-label={t('live.drawSmall')}
              onClick={onSmall}
              className="grid size-11 shrink-0 place-items-center rounded-full bg-white/15"
            >
              <LiveIcon name="shrink" />
            </button>
          ) : null}
        </div>
        {won ? null : counting ? (
          <p
            role="timer"
            aria-label={t('rewards.draw.countdownLabel')}
            dir="ltr"
            className="text-5xl leading-none font-extrabold text-[#f2b100] tabular-nums"
          >
            {last <= 10 ? last : clock}
          </p>
        ) : item.status === 'open' ? (
          <div
            role="progressbar"
            aria-label={t('live.joinedDraw')}
            aria-valuemin={0}
            aria-valuemax={item.min}
            aria-valuenow={Math.min(item.joined, item.min)}
            className="flex items-center gap-3 pb-2 font-bold tabular-nums"
          >
            {formatCount(item.joined)}
            <span className="h-2.5 flex-1 overflow-hidden rounded-pill bg-white/20">
              <span
                className="block h-full rounded-pill bg-[#f2b100] transition-[width]"
                style={{ width: `${String(Math.min(100, (item.joined / item.min) * 100))}%` }}
              />
            </span>
            {formatCount(item.min)}
          </div>
        ) : (
          <p role="status" className="truncate pb-1 text-2xl font-extrabold">
            {line}
          </p>
        )}
      </div>
      {won ? (
        <Won prize={prize} winners={winners} segments={segments} />
      ) : (
        <div className="w-(--wheel) shrink-0">
          <Wheel
            segments={segments}
            rotation={state.rotation}
            durationMs={state.durationMs}
            winnerIndex={winnerIndex}
            label={t('rewards.draw.wheelLabel', { count: item.joined })}
            className=""
            // The host's video is there, placed by its own page (index.css, fw-hub).
            hub={null}
          />
        </div>
      )}
      <div
        className={cn(
          'relative flex w-full flex-col items-center gap-2.5 px-4 pt-4 [scrollbar-width:none] short:pt-2.5',
          won ? 'shrink-0 short:flex-row' : 'fw-room min-h-0 flex-1 overflow-y-auto',
        )}
      >
        {counting && last <= 10 ? (
          <>
            <div aria-hidden dir="ltr" className="fw-room-bars flex w-full max-w-sm gap-1.5">
              {Array.from({ length: 10 }, (_, i) => (
                <span
                  key={i}
                  className={cn(
                    'h-3 flex-1 rounded-pill',
                    i < last ? 'bg-[#f2b100]' : 'bg-white/20',
                  )}
                />
              ))}
            </div>
            {item.meJoined ? (
              <p className="text-lg font-bold short:hidden">{t('live.hold')}</p>
            ) : null}
          </>
        ) : item.status !== 'drawn' && prize.newest[0] ? (
          // A new key each time somebody joins, so the name pops again.
          <p
            key={item.joined}
            role="status"
            className="fw-pop w-full truncate rounded-pill bg-white/12 px-4 py-2.5 text-sm font-bold"
          >
            {t('live.drawNewest', { name: prize.newest[0], n: formatCount(item.joined) })}
          </p>
        ) : null}
        {won ? null : (
          <ul aria-live="polite" aria-label={t('live.winners')} className="flex flex-col gap-1">
            {winners.map((w) => (
              <li
                key={w.rank}
                className="fw-pop rounded-pill bg-white px-5 py-2 text-lg font-extrabold text-[#0f2420]"
              >
                {MEDALS[w.rank - 1] ?? w.rank} {w.name} {w.me ? t('rewards.draw.me') : ''}
              </li>
            ))}
          </ul>
        )}
        {won && winners.some((w) => w.me) ? (
          <button
            type="button"
            onClick={() => {
              setClaim(true);
            }}
            className="h-14 w-full rounded-pill bg-[#0f2420] text-lg font-bold text-white"
          >
            {t('rewards.draw.claim')}
          </button>
        ) : null}
        {won && host ? <DrawAgain host={host} /> : null}
        {host ? <DrawNow prize={prize} host={host} /> : won ? null : <JoinButton prize={prize} />}
        {leave}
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

const BIG = 700;

/** The winner's slice grown over the screen, with their face in it. */
function Won({
  prize: { item },
  winners,
  segments,
}: {
  prize: LivePrizeView;
  winners: DrawItem['winners'];
  segments: readonly Segment[];
}) {
  const { t } = useTranslation();
  const first = winners[0];
  const account = useSession((s) => s.account);
  const people = useQuery({
    queryKey: ['draws', 'live-faces', item.roundId],
    queryFn: () => getDrawParticipants(account?.phone ?? '', item.roundId, 0),
    staleTime: Infinity,
  });
  if (!first) return null;
  const at = Math.max(
    0,
    segments.findIndex((x) => x.key === first.key),
  );
  const slice = (n: number) => segments[(at + n + segments.length) % segments.length];
  // By name only when nobody else in the draw has the same one.
  const same = (people.data?.items ?? []).filter((p) => p.name === first.name);
  const photo = first.me ? account?.avatar : same.length === 1 ? same[0]?.avatar : '';
  return (
    <>
      <svg
        aria-hidden
        viewBox="0 0 390 520"
        preserveAspectRatio="xMidYMin slice"
        className="fw-won absolute inset-x-0 top-[37%] bottom-0 h-[63%] w-full"
      >
        <g transform={`translate(195 ${String(BIG + 14)})`}>
          {[-2, -1, 0, 1, 2].map((n) => (
            <path
              key={n}
              d={slicePath(0, 10, BIG)}
              transform={`rotate(${String(n * 36 - 18)})`}
              fill={slice(n)?.color}
              stroke="#fff"
              strokeWidth="6"
            />
          ))}
        </g>
        <path d="M178 2h34L195 34Z" fill="#0f0f0f" stroke="#fff" strokeWidth="3" />
      </svg>
      <div
        data-won
        // Down to where the slice begins.
        className="relative min-h-[calc(43dvh-76px-env(safe-area-inset-top))] w-full shrink-0 px-4"
      >
        <p className="truncate text-base font-semibold text-mint">
          {t('live.won', { title: item.title })}
        </p>
        <ul aria-live="polite" aria-label={t('live.winners')}>
          {winners.map((w, i) => (
            <li
              key={w.rank}
              className={cn(
                'truncate leading-snug font-extrabold',
                i === 0
                  ? winners.length > 1
                    ? 'text-3xl'
                    : 'text-[clamp(32px,12vw,52px)]'
                  : 'text-lg',
              )}
            >
              {winners.length > 1 ? `${MEDALS[w.rank - 1] ?? String(w.rank)} ` : ''}
              {w.name}
            </li>
          ))}
        </ul>
      </div>
      <div
        className="fw-room relative flex min-h-0 w-full flex-1 flex-col items-center gap-3 overflow-hidden pt-3"
        style={{ color: slice(0)?.textColor }}
      >
        <span className="fw-room-face rounded-full border-[6px] border-white">
          <Avatar name={first.name} seed={first.key} src={photo} size={116} />
        </span>
        <p className="max-w-52 text-base leading-relaxed font-bold">
          {first.me ? t('live.wonMe') : t('live.wonOf', { n: formatCount(item.joined) })}
        </p>
      </div>
    </>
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
      <h3 className="font-bold">{t('live.prizes')}</h3>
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
          className="flex min-h-20 items-center gap-3 rounded-[22px] border-[3px] border-line px-3 py-2 text-start font-bold hover:bg-chip aria-pressed:border-read"
        >
          <Ring size={56} part={r.min ? r.joined / r.min : 0} className="text-read">
            <LiveIcon name="gift" size={24} />
          </Ring>
          <span className="min-w-0 flex-1">
            {r.title}
            <span className="block text-xs font-normal text-sub">
              {r.live_only ? (
                <>
                  <LiveOnlyChip />{' '}
                </>
              ) : null}
              {r.id === current
                ? t('live.prizeOff')
                : r.status === 'drawn'
                  ? t('live.prizeDrawn')
                  : t('rewards.draw.joinedOf', {
                      joined: formatCount(r.joined),
                      min: formatCount(r.min),
                    })}
            </span>
          </span>
          {r.id === current ? (
            <span className="text-read">
              <LiveIcon name="check" size={26} />
            </span>
          ) : null}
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
