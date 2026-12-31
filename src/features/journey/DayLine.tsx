import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { getMyDay, takeJourneyGift, type DayTip, type MyDay, type StepKey } from '@/api/day';
import { onDid } from '@/api/did';
import { cn } from '@/components/ui/cn';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { queryKeys } from '@/features/account/queries';
import { useErrorText } from '@/features/account/useErrorText';
import { useStreak } from '@/features/engagement/streak';
import { useOnboarding } from '@/features/follows/onboarding';
import { useSendState } from '@/features/home/sendState';
import { useComposer } from '@/features/khawater/composerState';
import { pickStory } from '@/features/khawater/stories/pickStory';
import { firstName, formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { cairoDay, hide, isHidden, readHidden, writeHidden, type Hidden } from './hide';
import { Tree } from './Tree';

type Active = Exclude<MyDay, { mode: 'off' }>;
const THANKS_MS = 3000;

/** What is left to do today; null: done (or nothing to suggest). */
const todo = (d: Active) =>
  d.mode === 'journey' ? d.today : d.tip && !d.tip.done ? d.tip.kind : null;

function useMyDay() {
  const phone = useSession((s) => s.account?.phone ?? '');
  // After today's check-in: the day itself counts.
  const checkedIn = useStreak((s) => s.days !== null);
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: ['my-day', phone],
    queryFn: () => getMyDay(phone),
    enabled: Boolean(phone) && checkedIn,
    staleTime: 60_000,
    retry: false,
  });
  useEffect(
    () =>
      onDid(() => {
        void queryClient.invalidateQueries({ queryKey: ['my-day'] });
      }),
    [queryClient],
  );
  return q.data && q.data.mode !== 'off' ? q.data : null;
}

/**
 * One quiet line on «الرئيسية»: the week's tree and one small thing to do. A tap opens it in its
 * place, × hides it until tomorrow, and it goes away by itself once the thing is done.
 */
export function DayLine() {
  const { t } = useTranslation();
  const account = useSession((s) => s.account);
  const day = useMyDay();
  const phone = account?.phone ?? '';
  const today = cairoDay();
  const [hidden, setHidden] = useState<Hidden | null>(() => readHidden(phone));
  const [open, setOpen] = useState(false);
  const [gift, setGift] = useState(false);
  const left = day ? todo(day) : null;
  // Seen undone, now done: thanked for a moment. Done before it was ever seen: nothing to say.
  const [seen, setSeen] = useState(false);
  if (left && !seen) setSeen(true);
  const ready = day?.mode === 'journey' && day.gift_ready;
  const thanks = Boolean(day) && !left && !ready && seen;
  useEffect(() => {
    if (!thanks) return;
    const timer = window.setTimeout(() => {
      setSeen(false);
      setOpen(false);
    }, THANKS_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [thanks]);

  if (!account || !day) return null;
  // The gift waits for its owner, hidden or not.
  if (!ready && !thanks && (!left || isHidden(hidden, today))) return null;

  const title = ready
    ? t('journey.giftReady')
    : thanks
      ? t('journey.thanks')
      : day.mode === 'journey' && left
        ? t(`journey.steps.${left as StepKey}`, { count: needOf(day, left) })
        : day.mode === 'week' && day.tip
          ? tipTitle(t, day.tip)
          : '';
  const sub = ready
    ? t('journey.giftReadySub')
    : thanks
      ? t('journey.tomorrow')
      : t(day.mode === 'journey' ? 'journey.dayOf' : 'journey.weekOf', {
          n: formatCount(day.mode === 'journey' ? day.fruits + 1 : day.fruits),
          of: formatCount(day.total),
        });

  return (
    <section aria-label={t('journey.label')} className="px-3 py-2.5">
      <div className={cn('rounded-2xl bg-chip', open && 'pb-3')}>
        <div className="flex items-center">
          <button
            type="button"
            aria-expanded={ready || thanks ? undefined : open}
            disabled={thanks}
            onClick={() => {
              if (ready) setGift(true);
              else setOpen((o) => !o);
            }}
            className="flex min-w-0 flex-1 items-center gap-2.5 py-2 ps-3 text-start"
          >
            <Tree fruits={day.fruits} total={day.total} size={46} />
            <span className="min-w-0 flex-1">
              <span className="block fs-14.5 leading-snug font-bold">{title}</span>
              <span className="block text-xs text-sub">{sub}</span>
            </span>
          </button>
          {ready ? (
            <span aria-hidden className="pe-4 text-xl">
              🎁
            </span>
          ) : thanks ? (
            <span
              aria-hidden
              className="fw-pop me-3 grid size-7 place-items-center rounded-full bg-gold font-bold text-on-gold"
            >
              ✓
            </span>
          ) : (
            <button
              type="button"
              aria-label={t('journey.hide')}
              onClick={() => {
                const h = hide(hidden, today);
                writeHidden(phone, h);
                setHidden(h);
              }}
              className="grid size-tap shrink-0 place-items-center text-lg text-sub"
            >
              ✕
            </button>
          )}
        </div>
        {open && left && !ready ? <Details day={day} /> : null}
      </div>
      <GiftSheet
        open={gift}
        day={day}
        onClose={() => {
          setGift(false);
        }}
      />
    </section>
  );
}

const needOf = (d: Active, key: string) =>
  d.mode === 'journey' ? (d.steps.find((s) => s.key === key)?.need ?? 1) : 1;

function tipTitle(t: TFunction, tip: DayTip): string {
  const name = tip.name ?? '';
  if (tip.kind === 'reply') return t('journey.tips.reply', { name });
  if (tip.kind === 'story') return t('journey.tips.story');
  return tip.short
    ? t('journey.tips.drawShort', { n: formatCount(tip.short), name })
    : t('journey.tips.draw', { name });
}

/** Opened: the week, what the gift is, and the way to do today's thing. */
function Details({ day }: { day: Active }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const left = todo(day);
  const tip = day.mode === 'week' ? day.tip : null;
  const go = () => {
    if (left === 'follow') useOnboarding.getState().show(null);
    else if (left === 'post') useComposer.getState().show();
    else if (left === 'story') pickStory();
    else if (left === 'draw') void navigate('/rewards');
    else if (left === 'invite') {
      useSendState.getState().requestFocusTree();
      void navigate('/ads');
    } else if (left === 'reply' && tip?.id) void navigate(`/khawater/${tip.id}`);
    else document.querySelector('main [data-post]')?.scrollIntoView({ behavior: 'smooth' });
  };
  return (
    <div className="px-3">
      {day.mode === 'journey' ? (
        <>
          <div className="grid place-items-center pb-2">
            <Tree fruits={day.fruits} total={day.total} size={210} numbers />
          </div>
          <ol>
            {day.steps.map((s, i) => (
              <li
                key={s.key}
                className={cn(
                  'flex items-center gap-3 py-1.5 text-sm',
                  s.key === left ? 'font-bold' : !s.done && 'text-sub',
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    'grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold',
                    s.done ? 'bg-gold text-on-gold' : 'bg-surface',
                  )}
                >
                  {s.done ? '✓' : i + 1}
                </span>
                <span className="flex-1">
                  {t(`journey.steps.${s.key}`, { count: s.need })}
                  {s.done ? <span className="sr-only"> {t('journey.done')}</span> : null}
                </span>
                {s.key === left && s.need > 1 ? (
                  <span className="text-sub tabular-nums">
                    {t('journey.of', { n: formatCount(s.n), of: formatCount(s.need) })}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
          <p className="py-2 text-xs text-sub">
            {t(day.gift > 0 ? 'journey.promise' : 'journey.promiseBadge', {
              gift: formatCount(day.gift),
            })}{' '}
            {t('journey.daysLeft', { count: day.days_left })}
          </p>
        </>
      ) : (
        <>
          <div aria-hidden className="flex justify-between px-1 py-2">
            {Array.from({ length: day.total }, (_, i) => (
              <span
                key={i}
                className={cn(
                  'grid size-7 place-items-center rounded-full text-xs font-bold',
                  i < day.fruits ? 'bg-gold text-on-gold' : 'bg-surface text-sub',
                )}
              >
                {i < day.fruits ? '✓' : i === day.total - 1 ? '🎁' : i + 1}
              </span>
            ))}
          </div>
          <p className="pb-2.5 text-xs text-sub">
            {t('journey.weekPromise', { gift: formatCount(day.gift) })}
          </p>
        </>
      )}
      <button
        type="button"
        onClick={go}
        className="h-11 w-full rounded-pill bg-primary fs-15 font-bold text-on-primary"
      >
        {left === 'reply'
          ? t('journey.go.reply', { name: tip?.name ?? '' })
          : t(`journey.go.${left ?? 'comment'}`)}
      </button>
    </div>
  );
}

function GiftSheet({ open, day, onClose }: { open: boolean; day: Active; onClose: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const account = useSession((s) => s.account);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  if (!account) return null;
  const take = async () => {
    setBusy(true);
    try {
      const n = await takeJourneyGift(account.phone);
      toast(n > 0 ? t('journey.took', { n: formatCount(n) }) : t('journey.tookBadge'));
      void queryClient.invalidateQueries({ queryKey: queryKeys.points(account.phone) });
      onClose();
      await queryClient.invalidateQueries({ queryKey: ['my-day'] });
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('journey.grown', { name: firstName(account.name) })}
      description={t('journey.grownSub')}
    >
      <div className="flex flex-col gap-4">
        <div className="grid place-items-center">
          <Tree fruits={day.total} total={day.total} size={280} numbers />
        </div>
        <div className="flex items-center gap-4 rounded-2xl bg-chip p-4">
          {day.gift > 0 ? (
            <bdi dir="ltr" className="fs-30 font-extrabold text-gold-ink">
              +{formatCount(day.gift)}
            </bdi>
          ) : (
            <span aria-hidden className="fs-30">
              🌳
            </span>
          )}
          <p>
            <span className="block font-bold">
              {t(day.gift > 0 ? 'journey.giftPoints' : 'journey.giftBadge')}
            </span>
            <span className="block text-sm text-sub">
              {t(day.gift > 0 ? 'journey.giftAlso' : 'journey.giftPaid')}
            </span>
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void take()}
          className="h-12 rounded-pill bg-gold text-base font-extrabold text-on-gold disabled:opacity-50"
        >
          {t('journey.take')}
        </button>
      </div>
    </Sheet>
  );
}
