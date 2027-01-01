import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { joinLive, letSpeak, reportLive, type LiveJoin } from '@/api/live';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { REPORT_REASONS } from '@/features/khawater/options';
import type { DrawItem } from '@/api/draws';
import { cn } from '@/components/ui/cn';
import { formatCount } from '@/lib/format';
import { useAdmin } from '@/state/admin';
import { twoNames } from '@/lib/twoNames';
import { useSession } from '@/state/session';
import { Fans } from './Fans';
import { ROUND } from './LiveBadge';
import { LiveChat } from './LiveChat';
import { GoalBar, PollCard } from './LiveExtras';
import { LiveIcon } from './LiveIcons';
import { Scrim, TopBar, WheelFace } from './LiveScreen';
import { CouponOffer, PinnedNote } from './LivePins';
import { DrawScreen, PrizeOffer } from './LivePrize';
import { useLivePrize } from './useLivePrize';
import { ChatToggle, Floating, HeartButton, ReactionBar } from './LiveReactions';
import { AskButton, SpeakSheet } from './Speak';
import { useChatHide } from './useChatHide';
import { useLivePoints } from './useLivePoints';
import { useMic } from './useMic';
import { useReactions } from './useReactions';
import { VoiceStrips } from './Voice';
import { onLost, watch } from './rtc';
import { useShareLive } from './shareLive';
import { useFaces } from './useFaces';
import { useAwake, useLiveNow, useLiveState, useVisibleBox } from './useLive';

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
          className="h-11 rounded-pill bg-primary px-5 font-bold text-on-primary"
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
  // The host's wheel opens on every screen; a viewer may make it small, or open it alone before
  // the host does. Their choice lasts until the host shows it, hides it, or a new round starts.
  const [mine, setMine] = useState<boolean | null>(null);
  const moment = prize ? `${prize.item.roundId}/${String(prize.show)}` : '';
  const [seen, setSeen] = useState(moment);
  if (moment !== seen) {
    setSeen(moment);
    setMine(null);
  }
  // Kept for the last screen: who won.
  const [last, setLast] = useState<DrawItem | null>(null);
  if (prize && prize.item !== last) setLast(prize.item);
  const [more, setMore] = useState(false);
  // A camera held sideways is shown whole; one held upright fills the screen.
  const [wide, setWide] = useState(false);
  const minutes = useLiveNow().data?.minutes ?? 60;
  const faces = useFaces(state, info?.host);
  const drawing = prize && (mine ?? prize.show) ? prize : null;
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
  const toggle = (edge: boolean) => (
    <ChatToggle hidden={hidden} unread={unread} edge={edge} onClick={toggleChat} />
  );
  // Beside the comments, or on a short phone up by the title.
  const shareButton = (where: string) => (
    <button
      type="button"
      onClick={() => {
        if (info) void share({ id, title: info.title, name: info.host.name });
      }}
      aria-label={t('live.share')}
      className={cn(ROUND, where)}
    >
      <LiveIcon name="share" />
    </button>
  );
  const poll = drawing ? null : (state?.poll ?? null);
  const winners = last?.status === 'drawn' ? last.winners : [];
  return (
    <section
      aria-label={t('live.of', { name: info?.host.name ?? '' })}
      style={box}
      {...layer}
      className="fw-live fixed inset-x-0 top-0 z-40 flex h-dvh touch-pan-y flex-col overflow-hidden bg-stage text-white"
    >
      {message === null ? (
        <video
          ref={video}
          autoPlay
          playsInline
          aria-label={t('live.video')}
          // A tap on the picture is a heart, or brings it back over a draw; buttons do the same.
          onClick={() => {
            if (drawing) setMine(false);
            else if (info) tap('heart');
          }}
          onPlaying={() => {
            setPlaying(true);
          }}
          onWaiting={() => {
            setPlaying(false);
          }}
          onResize={(e) => {
            // Close to a square too: part of a shared screen, and its sides would be cut off.
            setWide(e.currentTarget.videoWidth > e.currentTarget.videoHeight * 0.8);
          }}
          className={
            drawing
              ? 'fw-hub'
              : cn('absolute inset-0 size-full', wide ? 'object-contain' : 'object-cover')
          }
        />
      ) : null}
      {message !== null ? (
        <div className="m-auto flex w-full max-w-md flex-col items-center gap-3 overflow-y-auto p-5 text-center">
          {info ? <WheelFace card={info.host} size={172} /> : null}
          <h2 className="mt-2 fs-28 leading-snug font-extrabold">{message}</h2>
          {state?.status === 'ended' && info ? (
            <>
              <p className="text-mint">{t('live.overThanks', { name: info.host.name })}</p>
              {state.mine.points > 0 ? (
                <p className="mt-2 flex w-full items-center gap-4 rounded-[26px] bg-[#f2b100] px-5 py-4 text-start text-lg font-bold text-[#2a2000]">
                  <b className="text-5xl leading-none font-extrabold">
                    {formatCount(state.mine.points)}
                  </b>
                  {t('live.earned')}
                </p>
              ) : null}
              {winners.length > 0 && last ? (
                <p className="font-bold">
                  {t('live.wonLine', {
                    name: winners.map((w) => w.name).join('، '),
                    title: last.title,
                  })}
                </p>
              ) : null}
              <Link
                to={`/u/${info.host.id}`}
                className="mt-4 grid h-14 w-full place-items-center rounded-pill bg-white text-lg font-bold text-[#0f2420]"
              >
                <span className="max-w-[90%] truncate">
                  {t('live.hostPage', { name: info.host.name })}
                </span>
              </Link>
            </>
          ) : null}
          {state?.status === 'ended' && info ? (
            <>
              <Link
                to="/live-activity"
                className="grid h-13 w-full place-items-center rounded-pill bg-white/15 font-bold"
              >
                {t('live.activity')}
              </Link>
              <p className="text-center text-sm text-mint">{t('live.statsWhere')}</p>
            </>
          ) : null}
          <button
            type="button"
            onClick={leave}
            className="h-13 w-full rounded-pill bg-white/15 font-bold"
          >
            {t('live.back')}
          </button>
        </div>
      ) : (
        <>
          {drawing ? null : (
            <>
              <Scrim />
              {info ? (
                <TopBar
                  host={info.host}
                  part={(state?.left ?? 0) / (minutes * 60)}
                  viewers={state?.viewers}
                  title={
                    <h2 className="truncate text-base leading-tight font-bold">
                      {/* On a phone the bar has room for two names. */}
                      <span className="sm:hidden">{twoNames(info.host.name)}</span>
                      <span className="hidden sm:inline">{info.host.name}</span>
                    </h2>
                  }
                >
                  {state ? <Fans id={id} state={state} /> : null}
                  <CloseButton onClick={leave} />
                </TopBar>
              ) : (
                <div className="relative flex justify-end px-3 pt-[calc(env(safe-area-inset-top)+12px)]">
                  <CloseButton onClick={leave} />
                </div>
              )}
              {info ? (
                <div className="relative flex items-center gap-2 px-4 pt-1">
                  <p className="min-w-0 flex-1 truncate text-sm font-semibold [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]">
                    {info.title}
                  </p>
                  {shareButton('hidden size-11 short:grid')}
                  <button
                    type="button"
                    onClick={() => {
                      setReporting(true);
                    }}
                    aria-label={t('live.report')}
                    className="grid size-11 shrink-0 place-items-center rounded-full bg-stage/70 hover:bg-stage"
                  >
                    <LiveIcon name="flag" size={20} />
                  </button>
                </div>
              ) : null}
              <PinnedNote text={state?.note} />
              <GoalBar goal={state?.goal} />
            </>
          )}
          <VoiceStrips
            className={drawing ? 'order-2 mb-2' : 'mt-2'}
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
              viewers={state?.viewers ?? 0}
              second={state?.second}
              onSmall={() => {
                setMine(false);
              }}
            />
          ) : (
            <div className="fw-room pointer-events-none relative flex min-h-0 flex-1 flex-col items-end justify-between pt-2">
              {prize ? (
                <PrizeOffer
                  prize={prize}
                  onOpen={() => {
                    setMine(true);
                  }}
                />
              ) : (
                <span />
              )}
              {!playing ? (
                <p
                  role="status"
                  className="self-center rounded-pill bg-stage/85 px-5 py-2.5 font-bold"
                >
                  {t('live.connecting')}
                </p>
              ) : null}
              {hidden && info ? <div className="mb-3 self-start">{toggle(true)}</div> : <span />}
            </div>
          )}
          <div className="relative order-3 flex flex-col gap-3 px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
            {silent ? (
              <button
                type="button"
                onClick={() => {
                  if (video.current) video.current.muted = false;
                  setSilent(false);
                }}
                className="flex h-12 items-center gap-2 self-center rounded-pill bg-white px-5 font-bold text-[#0f2420]"
              >
                <LiveIcon name="sound" />
                {t('live.unmute')}
              </button>
            ) : null}
            {poll ? (
              <PollCard key={poll.id} id={id} poll={poll} onDone={() => void refresh()} />
            ) : null}
            <CouponOffer
              coupon={drawing ? null : (state?.coupon ?? null)}
              left={state?.coupon_left}
              onBought={() => void refresh()}
            />
            {info && (hidden || more) ? (
              <ReactionBar onTap={tap} heart={hidden}>
                {hidden && drawing ? toggle(false) : null}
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
                  faces={faces}
                  room={drawing ? 'line' : poll ? 'some' : 'full'}
                  idle={
                    <button
                      type="button"
                      aria-label={t('live.moreReacts')}
                      aria-expanded={more}
                      onClick={() => {
                        setMore(!more);
                      }}
                      className="grid size-11 shrink-0 place-items-center rounded-full"
                    >
                      <LiveIcon name="smile" size={26} />
                    </button>
                  }
                  after={<HeartButton onTap={tap} />}
                  rail={
                    <>
                      {drawing ? null : (
                        <>
                          {shareButton('short:hidden')}
                          {state ? <AskButton id={id} state={state} refresh={refresh} /> : null}
                        </>
                      )}
                      {toggle(false)}
                    </>
                  }
                />
              </div>
            ) : null}
          </div>
        </>
      )}
      <SpeakSheet state={state} mic={mic} host={info?.host} />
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

function CloseButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t('common.close')}
      className="grid size-11 shrink-0 place-items-center rounded-full bg-stage/70 hover:bg-stage"
    >
      <LiveIcon name="close" />
    </button>
  );
}
