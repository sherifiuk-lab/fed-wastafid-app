import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { joinLive, letSpeak, reportLive, type LiveJoin } from '@/api/live';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { MemberFace } from '@/features/follows/MemberFace';
import { REPORT_REASONS } from '@/features/khawater/options';
import { useAdmin } from '@/state/admin';
import { useSession } from '@/state/session';
import { Fans } from './Fans';
import { LiveBadge, LiveChat } from './LiveChat';
import { CouponOffer, PinnedNote } from './LivePins';
import { DrawScreen, PrizeOffer } from './LivePrize';
import { pip, useLivePrize } from './useLivePrize';
import { ChatToggle, Floating, ReactionBar } from './LiveReactions';
import { AskButton, SpeakSheet } from './Speak';
import { useChatHide } from './useChatHide';
import { useLivePoints } from './useLivePoints';
import { useMic } from './useMic';
import { useReactions } from './useReactions';
import { VoiceStrips } from './Voice';
import { onLost, watch } from './rtc';
import { useShareLive } from './shareLive';
import { useAwake, useLiveState, useVisibleBox } from './useLive';

/** One broadcast, full screen, with its comments over it. */
export function WatchPage({ id }: { id: string }) {
  const signedIn = useSession((s) => Boolean(s.account));
  const { t } = useTranslation();
  const openAuth = useSession((s) => s.openAuth);
  if (!signedIn)
    return (
      <section className="flex flex-col items-center gap-3 px-4 py-10 text-center">
        <p className="font-bold">{t('live.signIn')}</p>
        <button
          type="button"
          onClick={() => {
            openAuth();
          }}
          className="h-11 rounded-pill bg-ink px-5 font-bold text-on-ink"
        >
          {t('app.signIn')}
        </button>
      </section>
    );
  return <Watch key={id} id={id} />;
}

function Watch({ id }: { id: string }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const box = useVisibleBox();
  const qc = useQueryClient();
  const share = useShareLive();
  const phone = useSession((s) => s.account?.phone ?? '');
  const isAdmin = useAdmin((s) => s.status === 'admin');
  const [info, setInfo] = useState<LiveJoin | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [silent, setSilent] = useState(false);
  const [reporting, setReporting] = useState(false);
  // One more each time the video has to be asked for again.
  const [attempt, setAttempt] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const joinedRev = useRef(0);
  const { state, comments, refresh, drop } = useLiveState(info ? id : null, (s) => {
    // The host came back after a cut on a new connection: ask for the new video.
    if (s.status === 'live' && s.rev > joinedRev.current) {
      joinedRev.current = s.rev;
      setAttempt((n) => n + 1);
    }
  });
  const { floats, tap } = useReactions(info ? id : null, state?.reactions);
  const prize = useLivePrize(id, state);
  // The round whose draw this viewer made small.
  const [small, setSmall] = useState('');
  const drawing = prize?.show && small !== prize.item.roundId ? prize : null;
  const {
    chat,
    layer,
    hidden,
    unread,
    toggle: toggleChat,
  } = useChatHide(comments, drawing !== null);
  const mic = useMic(id, state, refresh);
  useLivePoints(state);
  const over = state?.status === 'ended' || state?.status === 'kicked';
  useAwake(info !== null && !over);

  const play = useCallback((media: MediaStream) => {
    const v = video.current;
    if (!v) return;
    if (v.srcObject !== media) v.srcObject = media;
    v.play().catch(() => {
      // Sound before a touch is refused on some phones: the picture first, then a button.
      v.muted = true;
      setSilent(true);
      void v.play().catch(() => undefined);
    });
  }, []);

  useEffect(() => {
    if (over) return;
    let on = true;
    let pc: RTCPeerConnection | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const again = () => {
      if (on) setAttempt((n) => n + 1);
    };
    const open = async () => {
      let joined: LiveJoin;
      try {
        joined = await joinLive(phone, id);
      } catch (e) {
        // The database's own answer: it is over, full, or not for me.
        if (on) setError(errorText(e));
        return;
      }
      if (!on) return;
      joinedRev.current = Math.max(joinedRev.current, joined.rev);
      setInfo(joined);
      try {
        const next = await watch(joined.ticket, (m) => {
          if (on) play(m);
        });
        // The page may have closed while it was connecting.
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
        if (!on) {
          next.close();
          return;
        }
        pc = next;
        onLost(next, again);
      } catch {
        timer = setTimeout(again, 3000);
      }
    };
    void open();
    return () => {
      on = false;
      clearTimeout(timer);
      pc?.close();
    };
  }, [attempt, over, id, phone, errorText, play]);

  const leave = () => {
    void qc.invalidateQueries({ queryKey: ['live'] });
    void navigate('/khawater', { replace: true });
  };

  const message =
    error ??
    (state?.status === 'kicked'
      ? t('live.youWereKicked')
      : state?.status === 'ended'
        ? t('live.over')
        : null);
  return (
    <section
      aria-label={t('live.of', { name: info?.host.name ?? '' })}
      style={box}
      {...layer}
      className="fixed inset-x-0 top-0 z-40 flex h-dvh touch-pan-y flex-col overflow-hidden bg-black text-white"
    >
      {message === null ? (
        <video
          ref={video}
          autoPlay
          playsInline
          aria-label={t('live.video')}
          // A tap on the picture is a heart, or brings it back over a draw; buttons do the same.
          onClick={() => {
            if (drawing) setSmall(drawing.item.roundId);
            else if (info) tap('heart');
          }}
          onPlaying={() => {
            setPlaying(true);
          }}
          onWaiting={() => {
            setPlaying(false);
          }}
          className={drawing ? pip(!hidden) : 'absolute inset-0 size-full object-contain'}
        />
      ) : null}
      <header className="relative flex items-center gap-2 p-3 pt-[max(12px,env(safe-area-inset-top))]">
        {info ? (
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <MemberFace card={info.host} size={40} />
            <div className="min-w-0 rounded-xl bg-black/60 px-2.5 py-1">
              <h2 className="truncate text-sm font-extrabold">{info.host.name}</h2>
              {info.title ? <p className="truncate text-xs">{info.title}</p> : null}
            </div>
          </div>
        ) : (
          <span className="flex-1" />
        )}
        <button
          type="button"
          onClick={leave}
          aria-label={t('common.close')}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-black/60 text-xl hover:bg-black/80"
        >
          <span aria-hidden>×</span>
        </button>
      </header>
      {message !== null ? (
        <div className="relative m-auto flex flex-col items-center gap-3 p-4 text-center">
          <p className="text-xl font-extrabold">{message}</p>
          <button
            type="button"
            onClick={leave}
            className="h-11 rounded-pill bg-white px-6 font-extrabold text-black"
          >
            {t('live.back')}
          </button>
        </div>
      ) : (
        <>
          <div className="relative flex items-center gap-2 px-3">
            {state ? <LiveBadge viewers={state.viewers} /> : null}
            <span className="flex-1" />
            {info && state ? <Fans id={id} state={state} /> : null}
            {info ? (
              <button
                type="button"
                onClick={() => void share({ id, title: info.title, name: info.host.name })}
                aria-label={t('live.share')}
                className="grid size-9 shrink-0 place-items-center rounded-full bg-black/60 text-base font-bold hover:bg-black/80"
              >
                <span aria-hidden>↗</span>
              </button>
            ) : null}
            {info ? (
              <button
                type="button"
                onClick={() => {
                  setReporting(true);
                }}
                aria-label={t('live.report')}
                className="grid size-9 shrink-0 place-items-center rounded-full bg-black/60 text-base hover:bg-black/80"
              >
                <span aria-hidden>🚩</span>
              </button>
            ) : null}
          </div>
          <PinnedNote text={state?.note} />
          <VoiceStrips
            stream={id}
            speakers={state?.speakers}
            silent={silent}
            onSilent={() => {
              setSilent(true);
            }}
            mic={mic.step === 'on' ? mic : undefined}
            onRemove={
              isAdmin
                ? (s) => {
                    letSpeak(phone, id, s.id, false).then(
                      () => void refresh(),
                      (e: unknown) => {
                        toastError(errorText(e));
                      },
                    );
                  }
                : undefined
            }
          />
          <Floating items={floats} />
          {drawing ? (
            <DrawScreen
              prize={drawing}
              onSmall={() => {
                setSmall(drawing.item.roundId);
              }}
            />
          ) : null}
          {!playing && !drawing ? (
            <p
              role="status"
              className="relative m-auto rounded-2xl bg-black/60 px-4 py-2 font-bold"
            >
              {t('live.connecting')}
            </p>
          ) : null}
          <div className="relative mt-auto flex flex-col gap-3 p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
            {silent ? (
              <button
                type="button"
                onClick={() => {
                  if (video.current) video.current.muted = false;
                  setSilent(false);
                }}
                className="h-11 self-center rounded-pill bg-white px-5 font-extrabold text-black"
              >
                🔊 {t('live.unmute')}
              </button>
            ) : null}
            {prize && !drawing ? (
              <PrizeOffer
                prize={prize}
                onOpen={() => {
                  setSmall('');
                }}
              />
            ) : null}
            {state?.coupon && !drawing ? (
              <CouponOffer coupon={state.coupon} onBought={() => void refresh()} />
            ) : null}
            {info ? (
              <ReactionBar onTap={tap}>
                {state ? <AskButton id={id} state={state} refresh={refresh} /> : null}
                <ChatToggle hidden={hidden} unread={unread} onClick={toggleChat} />
              </ReactionBar>
            ) : null}
            {info ? (
              <div ref={chat} hidden={hidden}>
                <LiveChat
                  id={id}
                  comments={comments}
                  manage={isAdmin}
                  refresh={refresh}
                  drop={drop}
                />
              </div>
            ) : null}
          </div>
        </>
      )}
      <SpeakSheet state={state} mic={mic} />
      <Sheet open={reporting} onOpenChange={setReporting} title={t('live.reportTitle')}>
        <div className="flex flex-col gap-2 pb-4">
          {REPORT_REASONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setReporting(false);
                reportLive(phone, id, r).then(
                  () => {
                    toast(t('live.reported'));
                  },
                  (e: unknown) => {
                    toastError(errorText(e));
                  },
                );
              }}
              className="h-12 rounded-chip bg-chip px-4 text-start font-bold hover:bg-chip-hover"
            >
              {t(`khawater.reasons.${r}`)}
            </button>
          ))}
        </div>
      </Sheet>
    </section>
  );
}
