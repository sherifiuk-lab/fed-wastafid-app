import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { onDid } from '@/api/did';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/toast';
import { DAY_MS, dialogOpen, quietUntil, stayQuiet } from '@/features/install/promptQuiet';
import { isIos, isStandalone } from '@/features/install/installState';
import { useSession } from '@/state/session';
import { pushState, turnOnPush } from './push';

const KEY = 'fw_push_ask_until';
/** «بعدين»: two weeks. */
const LATER_MS = 14 * DAY_MS;
/** A sheet is open (the comments…): wait for it to close, but not forever. */
const PATIENCE_MS = 120_000;
/** On an iPhone the app was just put on the home screen for this: ask soon after it opens. */
const IPHONE_AFTER_MS = 3000;

type Reason = 'comment' | 'post' | 'draw' | 'start';
const REASONS: Record<string, Reason> = {
  post_comment: 'comment',
  post_create: 'post',
  draw_join: 'draw',
};

const STEPS = ['step1', 'step2', 'step3', 'step4'] as const;

/** How an iPhone gets notifications: the app must be on the home screen first. */
export function IphoneSteps() {
  const { t } = useTranslation();
  return (
    <ol className="divide-y divide-line rounded-2xl bg-chip px-4">
      {STEPS.map((key, i) => (
        <li key={key} className="flex items-center gap-3 py-3 leading-relaxed">
          <span
            aria-hidden
            className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-on-primary"
          >
            {i + 1}
          </span>
          <span className="flex-1">{t(`push.iphone.${key}`)}</span>
          {i === 0 ? (
            <svg
              aria-hidden
              width="20"
              height="23"
              viewBox="0 0 15 17"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              className="shrink-0"
            >
              <path d="M4 6H1.5v9.5h12V6H11M7.5 11V1.5M4.5 4l3-3 3 3" />
            </svg>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

/**
 * «نبلغك لما حد يرد؟»: asked once there is something to hear back about (a comment, a post, a draw
 * joined), never when the app opens. «بعدين» keeps it away for two weeks.
 */
export function PushAsk() {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone);
  const [reason, setReason] = useState<Reason | null>(null);
  const [steps, setSteps] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!phone) return;
    let timer = 0;
    let gone = false;
    const consider = async (why: Reason, wait: number) => {
      if (timer || quietUntil(KEY) > Date.now()) return;
      const until = Date.now() + PATIENCE_MS;
      timer = -1;
      const state = await pushState().catch(() => 'none' as const);
      if (gone || (state !== 'off' && state !== 'install')) {
        timer = 0;
        return;
      }
      const tryOpen = () => {
        if (dialogOpen()) {
          timer = Date.now() < until ? window.setTimeout(tryOpen, 1000) : 0;
          return;
        }
        timer = 0;
        setSteps(false);
        setReason(why);
        setOpen(true);
      };
      timer = window.setTimeout(tryOpen, wait);
    };
    const stop = onDid((what) => {
      const why = REASONS[what];
      if (why) void consider(why, 1200);
    });
    if (isIos() && isStandalone()) void consider('start', IPHONE_AFTER_MS);
    return () => {
      gone = true;
      stop();
      if (timer > 0) window.clearTimeout(timer);
    };
  }, [phone]);

  const later = () => {
    stayQuiet(KEY, LATER_MS);
    setOpen(false);
  };
  const yes = async () => {
    setBusy(true);
    try {
      if ((await pushState()) === 'install') {
        setSteps(true);
        return;
      }
      const on = await turnOnPush();
      stayQuiet(KEY, LATER_MS);
      setOpen(false);
      toast(t(on ? 'push.on' : 'push.refused'));
    } catch {
      setOpen(false);
      toast(t('push.failed'));
    } finally {
      setBusy(false);
    }
  };

  if (!reason) return null;
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) later();
      }}
      title={t(steps ? 'push.iphone.title' : `push.ask.${reason}`)}
      description={t(steps ? 'push.iphone.why' : 'push.promise')}
    >
      {steps ? (
        <div className="flex flex-col gap-4">
          <IphoneSteps />
          <Button variant="primary" size="lg" block onClick={later}>
            {t('push.iphone.ok')}
          </Button>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button
            variant="primary"
            size="lg"
            className="flex-1"
            disabled={busy}
            onClick={() => void yes()}
          >
            {t('push.yes')}
          </Button>
          <Button variant="ghost" size="lg" onClick={later}>
            {t('push.later')}
          </Button>
        </div>
      )}
    </Sheet>
  );
}
