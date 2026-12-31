import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  closeLivePoll,
  removeLivePoll,
  setLiveGoal,
  startLivePoll,
  timeLiveCoupon,
  voteLivePoll,
  type LivePoll,
  type LiveState,
} from '@/api/live';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { Sheet } from '@/components/ui/Sheet';
import { toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { Heart, LiveIcon } from './LiveIcons';
import { useSecondsLeft } from './useSecondsLeft';
import { useMyCoupons } from './useMyCoupons';

const FIELD = 'h-12 w-full min-w-0 rounded-chip border border-line bg-surface px-4 text-base';
const CHIP =
  'h-11 flex-1 rounded-pill bg-chip px-3 text-sm font-bold whitespace-nowrap hover:bg-chip-hover aria-pressed:bg-primary aria-pressed:text-on-primary';

function useRun(onDone: () => void) {
  const errorText = useErrorText();
  return useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: onDone,
    onError: (e) => {
      toastError(errorText(e));
    },
  });
}

/** «لما نوصل 5,000 تفاعل ينزل …», filling up in front of everyone. */
export function GoalBar({ goal }: { goal: LiveState['goal'] }) {
  const { t } = useTranslation();
  if (!goal) return null;
  const now = formatCount(goal.now);
  const n = formatCount(goal.n);
  return (
    <div
      role="status"
      aria-label={
        goal.done
          ? t('live.goalDone', { title: goal.title })
          : t('live.goalLabel', { now, n, title: goal.title })
      }
      className={cn(
        'relative mx-4 mt-2 overflow-hidden rounded-2xl text-xs font-bold',
        goal.done ? 'bg-[#f2b100] text-[#2a2000]' : 'bg-stage/85',
      )}
    >
      <p aria-hidden className="flex items-center gap-2 px-3 py-2">
        <Heart size={16} className={cn('shrink-0', !goal.done && 'text-[#ff4d6d]')} />
        <span className="min-w-0 flex-1 truncate">
          {goal.done
            ? t('live.goalDone', { title: goal.title })
            : t('live.goalAt', { title: goal.title })}
        </span>
        {goal.done ? null : (
          <span dir="ltr" className="shrink-0 tabular-nums">
            {now} / {n}
          </span>
        )}
      </p>
      {goal.done ? null : (
        <span
          aria-hidden
          className="absolute bottom-0 start-0 h-1 rounded-pill bg-[#f2b100] transition-[width]"
          style={{ width: `${String((goal.now / goal.n) * 100)}%` }}
        />
      )}
    </div>
  );
}

/** A result nobody touched steps aside by itself. */
const RESULT_MS = 10_000;

/** Whether this screen has the question put aside. A new one, or its result, comes out again. */
function useAside(poll: LivePoll): [boolean, (aside: boolean) => void] {
  const [mine, setMine] = useState<{ open: boolean; aside: boolean } | null>(null);
  useEffect(() => {
    if (poll.open) return;
    const timer = setTimeout(() => {
      setMine((m) => (m && !m.open ? m : { open: false, aside: true }));
    }, RESULT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [poll.open]);
  return [
    mine?.open === poll.open && mine.aside,
    (aside) => {
      setMine({ open: poll.open, aside });
    },
  ];
}

/**
 * The host's question: a tap votes, then everyone sees how it stands. Anyone can put it aside
 * and bring it back; the host can take it off every screen once it is closed.
 */
export function PollCard({
  id,
  poll,
  host = false,
  onDone,
}: {
  id: string;
  poll: LivePoll;
  host?: boolean;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone ?? '');
  const run = useRun(onDone);
  const total = poll.votes.reduce((a, b) => a + b, 0);
  const [aside, setAside] = useAside(poll);
  const results = host || !poll.open || Boolean(poll.mine);
  if (aside)
    return (
      <button
        type="button"
        aria-expanded={false}
        onClick={() => {
          setAside(false);
        }}
        className="flex h-11 items-center gap-2 self-start rounded-pill bg-stage/90 px-4 text-sm font-bold ring-1 ring-white/20 ring-inset"
      >
        <LiveIcon name="poll" size={18} />
        {t(poll.open ? 'live.pollShow' : 'live.pollShowResult')}
      </button>
    );
  return (
    <section
      aria-label={t('live.poll')}
      className="rounded-3xl bg-stage/90 p-3 ring-1 ring-white/20 ring-inset"
    >
      <div className="flex items-center gap-2 pb-2">
        <div className="min-w-0 flex-1">
          <h3 dir="auto" className="text-sm font-bold break-words">
            {poll.question}
          </h3>
          {results ? (
            <p className="text-xs text-mint">
              {poll.open
                ? t('live.pollVotes', { n: formatCount(total) })
                : t('live.pollOver', { n: formatCount(total) })}
            </p>
          ) : null}
        </div>
        {host ? (
          <button
            type="button"
            disabled={run.isPending}
            onClick={() => {
              run.mutate(() => (poll.open ? closeLivePoll : removeLivePoll)(phone, id));
            }}
            className="h-11 shrink-0 rounded-pill bg-white/15 px-3 text-xs font-bold"
          >
            {t(poll.open ? 'live.pollClose' : 'live.pollRemove')}
          </button>
        ) : null}
        <button
          type="button"
          aria-label={t('live.pollAside')}
          onClick={() => {
            setAside(true);
          }}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-white/15"
        >
          <LiveIcon name="down" size={20} />
        </button>
      </div>
      {results ? (
        <ul className="grid grid-cols-2 gap-2">
          {poll.options.map((o, i) => {
            const part = total ? Math.round(((poll.votes[i] ?? 0) / total) * 100) : 0;
            return (
              <li
                key={i}
                className={cn(
                  'relative flex min-h-9 items-center justify-between gap-2 overflow-hidden rounded-xl bg-white/12 px-3 text-xs font-bold',
                  poll.mine === i + 1 && 'ring-2 ring-[#f2b100]',
                )}
              >
                <span
                  aria-hidden
                  className="absolute inset-y-0 start-0 bg-[#008069] transition-[width]"
                  style={{ width: `${String(part)}%` }}
                />
                <span dir="auto" className="relative min-w-0 truncate">
                  {o}
                </span>
                <span className="relative shrink-0 tabular-nums">{part}%</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {poll.options.map((o, i) => (
            <button
              key={i}
              type="button"
              disabled={run.isPending}
              onClick={() => {
                run.mutate(() => voteLivePoll(phone, poll.id, i + 1));
              }}
              className="min-h-11 rounded-xl bg-white px-3 text-sm font-bold break-words text-[#0f2420]"
            >
              {o}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

interface Editor {
  id: string;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}

export function PollEditor({ id, open, onClose, onDone }: Editor) {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone ?? '');
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '', '', '']);
  const filled = options.filter((o) => o.trim());
  const run = useRun(() => {
    setQuestion('');
    setOptions(['', '', '', '']);
    onClose();
    onDone();
  });
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('live.pollTitle')}
      description={t('live.pollHint')}
    >
      <form
        className="flex flex-col gap-2 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          run.mutate(() => startLivePoll(phone, id, question, filled));
        }}
      >
        <input
          value={question}
          maxLength={100}
          aria-label={t('live.pollQuestion')}
          placeholder={t('live.pollQuestion')}
          onChange={(e) => {
            setQuestion(e.target.value);
          }}
          className={FIELD}
        />
        <div className="grid grid-cols-2 gap-2">
          {options.map((o, i) => (
            <input
              key={i}
              value={o}
              maxLength={40}
              aria-label={t('live.pollOption', { n: i + 1 })}
              placeholder={i < 2 ? t('live.pollOption', { n: i + 1 }) : t('live.pollMore')}
              onChange={(e) => {
                setOptions(options.map((x, k) => (k === i ? e.target.value : x)));
              }}
              className={FIELD}
            />
          ))}
        </div>
        <Button
          type="submit"
          size="lg"
          variant="primary"
          disabled={run.isPending || !question.trim() || filled.length < 2}
        >
          {t('live.pollStart')}
        </Button>
      </form>
    </Sheet>
  );
}

const MINUTES = [null, 3, 5, 10] as const;

/** How long the pinned coupon stays in the broadcast. */
export function CouponTimer({
  id,
  left,
  onDone,
}: {
  id: string;
  left: number | null | undefined;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone ?? '');
  const run = useRun(onDone);
  const seconds = useSecondsLeft(left);
  return (
    <div role="group" aria-label={t('live.timer')} className="flex flex-col gap-2 pb-1">
      <p className="flex items-center justify-between gap-2 text-sm text-sub">
        {t('live.timer')}
        {seconds ? <CouponClock left={seconds} dark /> : null}
      </p>
      <div className="flex gap-1.5">
        {MINUTES.map((m) => (
          <button
            key={String(m)}
            type="button"
            aria-pressed={m === null ? left == null : undefined}
            disabled={run.isPending}
            onClick={() => {
              run.mutate(() => timeLiveCoupon(phone, id, m));
            }}
            className={CHIP}
          >
            {m === null ? t('live.timerOff') : t('live.timerN', { n: m })}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A coupon that comes out by itself once the reactions reach a number. */
export function GoalEditor({
  id,
  goal,
  open,
  onDone,
}: {
  id: string;
  goal: LiveState['goal'];
  open: boolean;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone ?? '');
  const { list } = useMyCoupons(open);
  const [coupon, setCoupon] = useState('');
  const [n, setN] = useState('1000');
  const run = useRun(onDone);
  const running = goal && !goal.done;
  if (!running && list.length === 0) return null;
  const chosen = coupon || (list[0]?.id ?? '');
  return (
    <section
      aria-label={t('live.goalTitle')}
      className="flex flex-col gap-2 border-t border-line pt-4"
    >
      <h3 className="font-bold">{t('live.goalTitle')}</h3>
      {running ? (
        <>
          <p className="text-sm">
            {t('live.goalLabel', {
              now: formatCount(goal.now),
              n: formatCount(goal.n),
              title: goal.title,
            })}
          </p>
          <Button
            size="lg"
            disabled={run.isPending}
            onClick={() => {
              run.mutate(() => setLiveGoal(phone, id, null));
            }}
          >
            {t('live.goalOff')}
          </Button>
        </>
      ) : (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run.mutate(() => setLiveGoal(phone, id, { n: Number(n), coupon: chosen }));
          }}
        >
          <p className="text-sm text-sub">{t('live.goalHint')}</p>
          <div className="flex gap-2">
            <input
              type="number"
              inputMode="numeric"
              min={10}
              max={1000000}
              required
              value={n}
              aria-label={t('live.goalN')}
              onChange={(e) => {
                setN(e.target.value);
              }}
              className={cn(FIELD, 'flex-1')}
            />
            <select
              value={chosen}
              aria-label={t('live.goalCoupon')}
              onChange={(e) => {
                setCoupon(e.target.value);
              }}
              className={cn(FIELD, 'flex-[1.5]')}
            >
              {list.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit" size="lg" variant="primary" disabled={run.isPending || !n}>
            {t('live.goalStart')}
          </Button>
        </form>
      )}
    </section>
  );
}

/** The coupon's clock, as «2:59», on the viewers' white card or on the dark sheet. */
export function CouponClock({ left, dark = false }: { left: number; dark?: boolean }) {
  const { t } = useTranslation();
  const time = `${String(Math.floor(left / 60))}:${String(left % 60).padStart(2, '0')}`;
  return (
    <span
      className={`flex items-center gap-1 text-xs font-bold tabular-nums ${dark ? 'text-danger' : 'text-[#a8001f]'}`}
    >
      <LiveIcon name="clock" size={14} />
      {t('live.timerLeft', { time })}
    </span>
  );
}
