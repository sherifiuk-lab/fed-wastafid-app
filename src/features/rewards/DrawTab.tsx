import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import type { DrawItem } from '@/api/draws';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { formatCount } from '@/lib/format';
import { buildSegments, formatClock } from '@/lib/wheel';
import { useSession } from '@/state/session';
import { formatCountdownLength, formatDateTime } from './format';
import { JoinSheet } from './JoinSheet';
import { LiveOnlyJoin } from './JoinWhere';
import { ParticipantsList } from './ParticipantsList';
import { PrizeSheet } from './PrizeSheet';
import { canJoin, isDrawing, isFull } from './status';
import { AUTO_REVEAL_WINDOW_MS, markSeen, useReveal, wasSeen } from './useReveal';
import { Wheel } from './Wheel';

const MEDALS: Record<number, string> = { 1: '🥇', 2: '🥈', 3: '🥉' };

function WinnerRow({
  winner,
  onClaim,
  pop = false,
}: {
  winner: DrawItem['winners'][number];
  onClaim?: (() => void) | undefined;
  pop?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <li
      className={cn(
        'flex items-center gap-3 py-2.5',
        pop && 'fw-pop',
        winner.me && 'bg-gold-soft/60',
      )}
    >
      <span
        aria-label={t('rewards.draw.rank', { rank: winner.rank })}
        className="grid size-9 shrink-0 place-items-center text-2xl"
      >
        {MEDALS[winner.rank] ?? winner.rank}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-base font-bold">
          {winner.name} {winner.me ? t('rewards.draw.me') : ''}
        </p>
        <p className="text-xs text-sub tabular-nums">
          <bdi dir="ltr">{winner.phoneHint}</bdi>
        </p>
      </div>
      {winner.me && onClaim ? (
        <Button variant="primary" onClick={onClaim}>
          {t('rewards.draw.claim')}
        </Button>
      ) : null}
    </li>
  );
}

/** One reward's draw: progress, countdown, wheel, live reveal and results (HANDOFF §3.5). */
function DrawStage({ item, balance, now }: { item: DrawItem; balance: number; now: number }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const signedIn = useSession((s) => Boolean(s.account));
  const openAuth = useSession((s) => s.openAuth);
  const segments = useMemo(
    () => buildSegments(item.wheel, t('rewards.draw.placeholder')),
    [item.wheel, t],
  );
  const { state, play } = useReveal();
  const [joining, setJoining] = useState(false);
  const [claimRound, setClaimRound] = useState<string | null>(null);

  // Live (or opened within 30 minutes of the result): play the reveal once on this device.
  const drawnAt = item.drawnAt ? Date.parse(item.drawnAt) : 0;
  const shouldAutoPlay =
    item.status === 'drawn' &&
    item.winners.length > 0 &&
    !wasSeen(item.roundId) &&
    now - drawnAt < AUTO_REVEAL_WINDOW_MS;
  useEffect(() => {
    if (shouldAutoPlay) void play(item, segments);
    else if (item.status === 'drawn' && !wasSeen(item.roundId)) markSeen(item.roundId);
  }, [shouldAutoPlay, item, segments, play]);

  const sponsorLine = [
    item.sponsor ? t('rewards.sponsor', { name: item.sponsor }) : null,
    item.winnersCount > 1
      ? t('rewards.winnersMany', { count: item.winnersCount })
      : t('rewards.winnersOne'),
  ]
    .filter(Boolean)
    .join(' • ');

  if (state.playing) {
    return (
      <div className="flex flex-col gap-4">
        <div className="text-center">
          <h2 className="text-xl font-bold">{t('rewards.draw.spinning', { title: item.title })}</h2>
          <p className="mt-1 text-sm text-sub">
            {item.winners.length > 1
              ? t('rewards.draw.spinsMany', { count: item.winners.length })
              : t('rewards.draw.spinsOne')}
          </p>
        </div>
        <Wheel
          segments={segments}
          rotation={state.rotation}
          durationMs={state.durationMs}
          winnerIndex={state.winnerIndex}
          label={t('rewards.draw.wheelLabel', { count: item.joined })}
        />
        <ul aria-live="polite" className="divide-y divide-line">
          {state.shown.map((w) => (
            <WinnerRow key={w.rank} winner={w} pop />
          ))}
        </ul>
      </div>
    );
  }

  const need = Math.max(0, item.min - item.joined);
  const percent =
    item.status === 'open'
      ? Math.min(100, Math.round((item.joined / Math.max(1, item.min)) * 100))
      : 100;
  const drawing = isDrawing(item, now);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-bold">{item.title}</h2>
        <p className="mt-1 text-sm text-sub">{sponsorLine}</p>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between text-sm">
          <span>
            {t('rewards.draw.joinedOf', {
              joined: formatCount(item.joined),
              min: formatCount(item.min),
            })}
          </span>
          <span className="text-sub">
            {item.status === 'open' && need
              ? t('rewards.draw.remaining', { count: need })
              : t('rewards.draw.complete')}
          </span>
        </div>
        <div className="flex h-2 overflow-hidden rounded-pill bg-chip" aria-hidden>
          <div className="h-full rounded-pill bg-ink" style={{ width: `${String(percent)}%` }} />
        </div>
      </div>

      {item.status === 'open' ? (
        <p className="text-sm text-sub">
          {t('rewards.draw.openHint', {
            countdown: formatCountdownLength(t, item.countdownMinutes),
          })}
        </p>
      ) : null}
      {item.status === 'counting' ? (
        <div className="flex flex-col items-center gap-1 text-center">
          <p className="text-sm text-sub">
            {drawing ? t('rewards.draw.drawingNow') : t('rewards.draw.countdownHint')}
          </p>
          {!drawing ? (
            <p
              role="timer"
              aria-label={t('rewards.draw.countdownLabel')}
              className="text-3xl font-bold tabular-nums"
              dir="ltr"
            >
              {formatClock(Date.parse(item.drawAt ?? '') - now)}
            </p>
          ) : null}
        </div>
      ) : null}

      {item.meJoined && item.status !== 'drawn' ? (
        <p className="self-center rounded-chip bg-chip px-3 py-1 text-sm font-semibold text-ok">
          {t('rewards.draw.joinedBadge')}
        </p>
      ) : canJoin(item, now) ? (
        item.liveOnly ? (
          <LiveOnlyJoin item={item} className="self-center text-center" />
        ) : !signedIn || balance >= item.points ? (
          <Button
            variant="primary"
            className="self-center"
            onClick={() => {
              if (signedIn) setJoining(true);
              else openAuth({ mode: 'signup' });
            }}
          >
            {t('rewards.draw.joinWithPoints', { points: formatCount(item.points) })}
          </Button>
        ) : (
          <Button className="self-center" onClick={() => void navigate('/rewards')}>
            {t('rewards.draw.needMore', { count: item.points - balance })}
          </Button>
        )
      ) : isFull(item, now) ? (
        <p className="self-center rounded-chip bg-chip px-3 py-1 text-center text-sm font-semibold">
          {t('rewards.draw.full')}
        </p>
      ) : null}

      <Wheel
        segments={segments}
        rotation={state.rotation}
        durationMs={0}
        winnerIndex={state.winnerIndex}
        label={t('rewards.draw.wheelLabel', { count: item.joined })}
      />

      <ParticipantsList roundId={item.roundId} joined={item.joined} />

      {item.status === 'drawn' ? (
        <section aria-labelledby="draw-results" className="flex flex-col gap-2">
          <h3 id="draw-results" className="text-sm text-sub">
            {item.winners.length > 1
              ? t('rewards.draw.winnersTitleMany', { title: item.title })
              : t('rewards.draw.winnersTitleOne', { title: item.title })}
            {item.sponsor ? ` — ${t('rewards.sponsor', { name: item.sponsor })}` : ''}
          </h3>
          {item.winners.length ? (
            <ul className="divide-y divide-line">
              {item.winners.map((w) => (
                <WinnerRow
                  key={w.rank}
                  winner={w}
                  onClaim={() => {
                    setClaimRound(item.roundId);
                  }}
                />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-sub">{t('rewards.draw.noEntries')}</p>
          )}
          {item.resultsUntil ? (
            <p className="text-xs text-sub">
              {t('rewards.draw.resultsUntil', { date: formatDateTime(item.resultsUntil) })}
            </p>
          ) : null}
          {item.winners.length ? (
            <Button className="self-start" onClick={() => void play(item, segments)}>
              {t('rewards.draw.replay')}
            </Button>
          ) : null}
        </section>
      ) : null}

      <p className="text-center text-xs text-sub">{t('rewards.draw.fairness')}</p>

      <JoinSheet
        item={joining ? item : null}
        balance={balance}
        onClose={() => {
          setJoining(false);
        }}
      />
      <PrizeSheet
        roundId={claimRound}
        onClose={() => {
          setClaimRound(null);
        }}
      />
    </div>
  );
}

/** «السحب» tab: chips per reward and the chosen draw. */
export function DrawTab({
  items,
  selectedId,
  balance,
  now,
}: {
  items: readonly DrawItem[];
  selectedId: string | undefined;
  balance: number;
  now: number;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const selected = items.find((i) => i.rewardId === selectedId);
  const selectedChip = useRef<HTMLButtonElement>(null);
  // Bring the chosen chip into view (the row scrolls sideways on phones).
  useEffect(() => {
    selectedChip.current?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [selectedId]);
  if (!selected)
    return <p className="ps-4 pe-4 py-8 text-center text-sm text-sub">{t('rewards.draw.none')}</p>;

  return (
    <div className="flex flex-col gap-4 pt-3">
      <div
        role="group"
        aria-label={t('rewards.draw.chipsLabel')}
        className="flex gap-2 overflow-x-auto ps-4 pe-4 pb-1 [scrollbar-width:none]"
      >
        {items.map((i) => (
          <button
            key={i.rewardId}
            ref={i.rewardId === selected.rewardId ? selectedChip : undefined}
            type="button"
            aria-pressed={i.rewardId === selected.rewardId}
            onClick={() => void navigate(`/rewards/draw/${i.rewardId}`, { replace: true })}
            className="relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-chip bg-chip px-3 text-sm font-semibold whitespace-nowrap after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] hover:bg-chip-hover aria-pressed:bg-primary aria-pressed:text-on-primary"
          >
            {i.status === 'counting' ? (
              <span aria-hidden className="fw-live-dot size-2 rounded-full bg-live" />
            ) : null}
            {i.status === 'drawn' ? <span aria-hidden>🏆</span> : null}
            {i.title}
          </button>
        ))}
      </div>
      <div className="ps-4 pe-4 pb-6">
        <DrawStage key={selected.roundId} item={selected} balance={balance} now={now} />
      </div>
    </div>
  );
}
