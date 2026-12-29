import { useQueryClient } from '@tanstack/react-query';
import { Capacitor } from '@capacitor/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { endLive, hostTicket, letSpeak, startLive } from '@/api/live';
import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { cn } from '@/components/ui/cn';
import { toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { useSession } from '@/state/session';
import { Fans } from './Fans';
import { LiveBadge, LiveChat } from './LiveChat';
import { clipType, createRecorder, postClip, type Recorder } from './clips';
import { filmDraw, type Film, type Scene } from './film';
import { createMix, type Mix } from './mix';
import { GiftPicker, NoteEditor, PinnedNote } from './LivePins';
import { DrawScreen, PrizeOffer } from './LivePrize';
import { pip, useLivePrize } from './useLivePrize';
import { ChatToggle, Floating } from './LiveReactions';
import { PlanSheet } from './PlanSheet';
import { GuestsSheet } from './Speak';
import { useChatHide } from './useChatHide';
import { useReactions } from './useReactions';
import { VoiceStrips } from './Voice';
import { onLost, openCamera, publish, type Facing } from './rtc';
import { useShareLive } from './shareLive';
import { useAwake, useLiveNow, useLiveState, useVisibleBox } from './useLive';

const ROUND =
  'relative grid h-11 w-11 min-w-0 place-items-center rounded-full bg-black/60 text-xl text-white hover:bg-black/80';

const clock = (s: number) =>
  `${String(Math.floor(s / 60))}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

interface Link {
  media: { current: MediaStream | null };
  pc: { current: RTCPeerConnection | null };
  /** The broadcast that is on; null once it is over or the page is closed. */
  live: { current: string | null };
}

/** Sends the camera up. After a cut: a new connection for the same broadcast, until one works. */
async function connect(link: Link, phone: string, stream: string, ticket: string): Promise<void> {
  if (!link.media.current) throw new Error('no camera');
  const next = await publish(link.media.current, ticket);
  if (link.live.current !== stream) {
    next.close();
    return;
  }
  link.pc.current?.close();
  link.pc.current = next;
  onLost(next, () => {
    void (async () => {
      for (let n = 0; n < 10 && link.live.current === stream; n++) {
        try {
          await connect(link, phone, stream, await hostTicket(phone, stream));
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 3000));
        }
      }
    })();
  });
}

/** «ابدأ بث مباشر»: the camera first, then the title and «ابدأ», then the broadcast itself. */
export function HostPage() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const box = useVisibleBox();
  const phone = useSession((s) => s.account?.phone ?? '');
  const name = useSession((s) => s.account?.name ?? '');
  const share = useShareLive();
  const now = useLiveNow();
  const allowed = now.data?.can_host === true;
  const [facing, setFacing] = useState<Facing>('user');
  const [camera, setCamera] = useState<'asking' | 'on' | 'refused'>('asking');
  const [title, setTitle] = useState('');
  const [stage, setStep] = useState<'ready' | 'starting' | 'live' | 'over'>('ready');
  const [muted, setMuted] = useState(false);
  const canKeep = clipType() !== null;
  const [keep, setKeep] = useState(true);
  const [clips, setClips] = useState({ waiting: 0, saved: 0, failed: 0 });
  const recorder = useRef<Recorder | null>(null);
  const mix = useRef<Mix | null>(null);
  const scene = useRef<Scene | null>(null);
  const film = useRef<Film | null>(null);
  const qc = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [id, setId] = useState<string | null>(null);
  const media = useRef<MediaStream | null>(null);
  const pc = useRef<RTCPeerConnection | null>(null);
  // Set on leaving: nothing that is still on its way may turn the camera back on.
  const gone = useRef(false);
  const live = useRef<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const { state, comments, refresh, drop } = useLiveState(stage === 'live' ? id : null);
  const { floats } = useReactions(stage === 'live' ? id : null, state?.reactions);
  const [sheet, setSheet] = useState<'note' | 'coupon' | 'plan' | 'guests' | null>(null);
  const prize = useLivePrize(id, stage === 'live' ? state : null);
  const drawing = prize?.show ? prize : null;
  const {
    chat,
    layer,
    hidden,
    unread,
    toggle: toggleChat,
  } = useChatHide(comments, drawing !== null);
  const [silent, setSilent] = useState(false);
  const closeSheet = () => {
    setSheet(null);
  };
  // The admin stopped it, or the time ran out.
  const ended = stage === 'live' && state?.status === 'ended';
  const step = ended ? 'over' : stage;
  useAwake(step === 'live');

  const show = useCallback((m: MediaStream) => {
    media.current = m;
    if (video.current) video.current.srcObject = m;
  }, []);

  /** Records what is on now, camera or draw, as a new piece. */
  const roll = useCallback(() => {
    const m = media.current;
    if (m) recorder.current?.start(mix.current?.record(m, film.current?.picture) ?? m);
  }, []);
  // The wheel and the winners go in a piece of their own, so the reel says who won.
  const filming = stage === 'live' && drawing !== null;
  useEffect(() => {
    if (!filming || !recorder.current) return;
    film.current = filmDraw(
      () => scene.current,
      () => video.current,
    );
    if (film.current) roll();
    return () => {
      const f = film.current;
      film.current = null;
      if (f) roll();
      f?.stop();
      scene.current = null;
    };
  }, [filming, roll]);

  // The pieces go up one after the other, on their own: leaving the page doesn't stop them.
  const record = (stream: string) => {
    if (!keep || !canKeep || !media.current) return;
    let last = Promise.resolve();
    recorder.current = createRecorder((piece) => {
      setClips((c) => ({ ...c, waiting: c.waiting + 1 }));
      last = last
        .then(() => postClip(phone, stream, piece))
        .then(
          () => {
            setClips((c) => ({ ...c, waiting: c.waiting - 1, saved: c.saved + 1 }));
            void qc.invalidateQueries({ queryKey: ['posts'] });
          },
          () => {
            setClips((c) => ({ ...c, waiting: c.waiting - 1, failed: c.failed + 1 }));
          },
        );
    });
    roll();
  };

  const shutDown = useCallback(() => {
    recorder.current?.stop();
    recorder.current = null;
    mix.current?.close();
    mix.current = null;
    pc.current?.close();
    pc.current = null;
    media.current?.getTracks().forEach((x) => {
      x.stop();
    });
    media.current = null;
  }, []);

  const start = useCallback(() => {
    openCamera('user').then(
      (m) => {
        if (gone.current) {
          m.getTracks().forEach((x) => {
            x.stop();
          });
          return;
        }
        show(m);
        setCamera('on');
      },
      () => {
        setCamera('refused');
      },
    );
  }, [show]);

  useEffect(() => {
    if (!allowed) return;
    gone.current = false;
    start();
    return () => {
      gone.current = true;
      shutDown();
      if (live.current) void endLive(phone, live.current).catch(() => undefined);
      live.current = null;
    };
  }, [allowed, phone, start, shutDown]);

  const go = async () => {
    setStep('starting');
    if (keep && canKeep) mix.current ??= createMix();
    try {
      const s = await startLive(phone, title);
      // Left while it was starting.
      if (gone.current) {
        await endLive(phone, s.id);
        return;
      }
      live.current = s.id;
      await connect({ media, pc, live }, phone, s.id, s.ticket);
      // The page was closed meanwhile: it already ended the broadcast.
      if (live.current !== s.id) return;
      setId(s.id);
      setStep('live');
      setClips({ waiting: 0, saved: 0, failed: 0 });
      record(s.id);
    } catch (e) {
      if (live.current) void endLive(phone, live.current).catch(() => undefined);
      live.current = null;
      setStep('ready');
      toastError(errorText(e));
    }
  };

  const finish = () => {
    shutDown();
    const was = live.current;
    live.current = null;
    if (was) void endLive(phone, was).catch(() => undefined);
    setAsking(false);
    setStep('over');
  };

  useEffect(() => {
    if (!ended) return;
    live.current = null;
    shutDown();
  }, [ended, shutDown]);

  const flip = async () => {
    const to: Facing = facing === 'user' ? 'environment' : 'user';
    // Phones open one camera at a time: the old one goes off first.
    const old = media.current;
    recorder.current?.stop();
    old?.getVideoTracks().forEach((x) => {
      x.stop();
    });
    const take = async (f: Facing) => {
      const m = await openCamera(f);
      m.getAudioTracks().forEach((x) => {
        x.enabled = !muted;
      });
      for (const s of pc.current?.getSenders() ?? []) {
        const track = m.getTracks().find((x) => x.kind === s.track?.kind);
        if (track) await s.replaceTrack(track);
      }
      old?.getTracks().forEach((x) => {
        x.stop();
      });
      show(m);
      roll();
      setFacing(f);
    };
    try {
      await take(to);
    } catch {
      await take(facing).catch(() => {
        toastError(t('live.cameraLost'));
      });
    }
  };

  const leave = () => {
    if (step === 'live') setAsking(true);
    else void navigate('/khawater', { replace: true });
  };

  return (
    <section
      aria-label={t('live.start')}
      style={box}
      {...layer}
      className="fixed inset-x-0 top-0 z-40 flex h-dvh touch-pan-y flex-col overflow-hidden bg-black text-white"
    >
      <video
        ref={video}
        autoPlay
        muted
        playsInline
        aria-label={t('live.preview')}
        className={cn(
          step === 'live' && drawing ? pip(!hidden) : 'absolute inset-0 size-full object-cover',
          facing === 'user' && '-scale-x-100',
          step === 'over' && 'hidden',
        )}
      />
      <header className="relative flex items-center gap-2 p-3 pt-[max(12px,env(safe-area-inset-top))]">
        {step === 'live' && state ? (
          <>
            <LiveBadge viewers={state.viewers} />
            <span className="rounded-md bg-black/60 px-2 py-1 text-xs font-bold tabular-nums">
              {t('live.left', { time: clock(state.left) })}
            </span>
          </>
        ) : null}
        <span className="flex-1" />
        <button
          type="button"
          onClick={leave}
          aria-label={step === 'live' ? t('live.end') : t('common.close')}
          className={
            step === 'live'
              ? 'h-11 rounded-pill bg-[#d6002b] px-5 text-sm font-extrabold text-white'
              : ROUND
          }
        >
          {step === 'live' ? t('live.end') : <span aria-hidden>×</span>}
        </button>
      </header>
      {now.data?.open === false && allowed && step !== 'over' ? (
        <p
          role="status"
          className="relative mx-3 rounded-xl bg-[#ffd54a] px-3 py-2 text-sm font-bold text-[#2a2000]"
        >
          ⚠️ {t('live.closed')}
        </p>
      ) : null}
      {step === 'live' ? <PinnedNote text={state?.note} /> : null}
      {step === 'live' && id && state ? (
        <>
          <div className="relative mx-3 mt-2 flex items-center gap-2">
            <Fans id={id} state={state} />
            {state.asks > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setSheet('guests');
                }}
                className="h-9 rounded-pill bg-[#ffd54a] px-3 text-xs font-extrabold text-[#2a2000]"
              >
                {t('live.guestAsks', { n: state.asks })}
              </button>
            ) : null}
          </div>
          <VoiceStrips
            stream={id}
            speakers={state.speakers}
            mic={undefined}
            onVoice={(member, sound) => {
              mix.current?.voice(member, sound);
            }}
            silent={silent}
            onSilent={() => {
              setSilent(true);
            }}
            onRemove={(s) => {
              letSpeak(phone, id, s.id, false).then(
                () => void refresh(),
                (e: unknown) => {
                  toastError(errorText(e));
                },
              );
            }}
          />
          {silent ? (
            <button
              type="button"
              onClick={() => {
                setSilent(false);
              }}
              className="relative mt-2 h-11 self-center rounded-pill bg-white px-5 font-extrabold text-black"
            >
              🔊 {t('live.unmute')}
            </button>
          ) : null}
        </>
      ) : null}
      {step === 'live' ? <Floating items={floats} /> : null}
      {step === 'live' && id && drawing ? (
        <DrawScreen prize={drawing} host={{ id, refresh }} sceneRef={scene} />
      ) : null}

      <div
        className={cn(
          'relative flex flex-col justify-end gap-3 p-3 pb-[max(12px,env(safe-area-inset-bottom))]',
          !(step === 'live' && drawing) && 'flex-1',
        )}
      >
        {now.isError || (now.data && !allowed) ? (
          <p className="m-auto rounded-2xl bg-black/60 p-4 text-center font-bold">
            {now.isError ? errorText(now.error) : t('live.notAllowed')}
          </p>
        ) : step === 'over' ? (
          <div className="m-auto flex flex-col items-center gap-3 text-center">
            <h2 className="text-2xl font-extrabold">{t('live.over')}</h2>
            <p>
              {state?.ended_by === 'admin'
                ? t('live.byAdmin')
                : state?.ended_by === 'limit'
                  ? t('live.byLimit')
                  : null}
            </p>
            <p className="font-bold">{t('live.peak', { n: state?.peak ?? 0 })}</p>
            {clips.waiting + clips.saved + clips.failed > 0 ? (
              <p role="status" className="max-w-xs text-sm">
                {clips.waiting > 0
                  ? t('live.clipSaving')
                  : clips.failed > 0
                    ? t('live.clipFailed', { n: clips.failed })
                    : t('live.clipSaved', { n: clips.saved })}
              </p>
            ) : null}
            <button
              type="button"
              onClick={leave}
              className="h-11 rounded-pill bg-white px-6 font-extrabold text-black"
            >
              {t('live.back')}
            </button>
          </div>
        ) : camera === 'refused' ? (
          <div className="m-auto flex max-w-xs flex-col items-center gap-3 rounded-2xl bg-black/60 p-4 text-center">
            <p className="font-bold">{t('live.cameraRefused')}</p>
            {Capacitor.isNativePlatform() ? (
              <p className="text-sm">{t('live.cameraInApp')}</p>
            ) : null}
            <Button
              size="lg"
              onClick={() => {
                setCamera('asking');
                start();
              }}
            >
              {t('live.again')}
            </Button>
          </div>
        ) : (
          <>
            {step === 'live' && id && prize && !drawing ? (
              <PrizeOffer prize={prize} host={{ id, refresh }} />
            ) : null}
            {step === 'live' && id ? (
              <div ref={chat} hidden={hidden}>
                <LiveChat id={id} comments={comments} manage refresh={refresh} drop={drop} />
              </div>
            ) : null}
            <div className="flex justify-center gap-1.5">
              <button
                type="button"
                className={ROUND}
                aria-label={t('live.flip')}
                disabled={camera !== 'on'}
                onClick={() => void flip()}
              >
                <span aria-hidden>🔄</span>
              </button>
              <button
                type="button"
                className={ROUND}
                aria-pressed={muted}
                aria-label={t('live.mute')}
                disabled={camera !== 'on'}
                onClick={() => {
                  media.current?.getAudioTracks().forEach((x) => {
                    x.enabled = muted;
                  });
                  setMuted(!muted);
                }}
              >
                <span aria-hidden>{muted ? '🔇' : '🎙️'}</span>
              </button>
              {step === 'live' && id ? (
                <button
                  type="button"
                  className={ROUND}
                  aria-label={t('live.share')}
                  onClick={() => void share({ id, title: title.trim(), name })}
                >
                  <span aria-hidden>↗</span>
                </button>
              ) : null}
              {step === 'live' && id ? (
                <>
                  <button
                    type="button"
                    className={ROUND}
                    aria-label={t('live.noteTitle')}
                    onClick={() => {
                      setSheet('note');
                    }}
                  >
                    <span aria-hidden>📌</span>
                  </button>
                  <button
                    type="button"
                    className={cn(
                      ROUND,
                      (state?.coupon ?? state?.prize) && 'ring-2 ring-[#ffd54a]',
                    )}
                    aria-label={t('live.giftTitle')}
                    onClick={() => {
                      setSheet('coupon');
                    }}
                  >
                    <span aria-hidden>🎁</span>
                  </button>
                  {state && state.speak_max > 0 ? (
                    <button
                      type="button"
                      className={cn(ROUND, state.asks > 0 && 'ring-2 ring-[#ffd54a]')}
                      aria-label={
                        state.asks > 0 ? t('live.guestsAsk', { n: state.asks }) : t('live.guests')
                      }
                      onClick={() => {
                        setSheet('guests');
                      }}
                    >
                      <span aria-hidden>🙋</span>
                    </button>
                  ) : null}
                  <span className="flex w-11 min-w-0">
                    <ChatToggle hidden={hidden} unread={unread} onClick={toggleChat} />
                  </span>
                </>
              ) : null}
            </div>
            {step !== 'live' ? (
              <form
                className="flex flex-col gap-2 rounded-2xl bg-black/60 p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (step === 'ready' && camera === 'on') void go();
                }}
              >
                <input
                  value={title}
                  maxLength={80}
                  aria-label={t('live.title')}
                  placeholder={t('live.title')}
                  onChange={(e) => {
                    setTitle(e.target.value);
                  }}
                  className="h-12 rounded-xl border border-white/40 bg-black/50 px-3 text-base text-white outline-none placeholder:text-white/80 focus:border-white"
                />
                {canKeep ? (
                  <label className="flex min-h-11 items-center gap-3 px-1 text-sm font-bold">
                    <input
                      type="checkbox"
                      checked={keep}
                      disabled={step !== 'ready'}
                      onChange={(e) => {
                        setKeep(e.target.checked);
                      }}
                      className="size-5 shrink-0 accent-[#d6002b]"
                    />
                    {t('live.keep')}
                  </label>
                ) : null}
                <button
                  type="submit"
                  disabled={step !== 'ready' || camera !== 'on'}
                  className="h-12 rounded-pill bg-[#d6002b] font-extrabold text-white"
                >
                  {step === 'starting'
                    ? t('live.starting')
                    : camera === 'asking'
                      ? t('live.opening')
                      : t('live.go')}
                </button>
                <button
                  type="button"
                  disabled={step !== 'ready'}
                  onClick={() => {
                    setSheet('plan');
                  }}
                  className="h-11 rounded-pill border border-white/60 text-sm font-bold"
                >
                  📅 {t('live.plan')}
                </button>
                <p className="text-center text-xs text-white/90">
                  {t('live.rules', { n: now.data?.minutes ?? 60 })}
                </p>
              </form>
            ) : null}
          </>
        )}
      </div>
      <PlanSheet open={sheet === 'plan'} title={title} onClose={closeSheet} />
      {id && step === 'live' ? (
        <>
          <NoteEditor
            key={state?.note}
            id={id}
            open={sheet === 'note'}
            text={state?.note ?? ''}
            onClose={closeSheet}
            onDone={() => void refresh()}
          />
          <GuestsSheet
            id={id}
            open={sheet === 'guests'}
            max={state?.speak_max ?? 2}
            onClose={closeSheet}
            onDone={() => void refresh()}
          />
          <GiftPicker
            id={id}
            open={sheet === 'coupon'}
            current={state?.coupon?.id ?? null}
            currentPrize={state?.prize?.id ?? null}
            onClose={closeSheet}
            onDone={() => void refresh()}
          />
        </>
      ) : null}
      <ConfirmSheet
        open={asking && step === 'live'}
        title={t('live.endTitle')}
        confirmLabel={t('live.end')}
        danger
        onConfirm={finish}
        onClose={() => {
          setAsking(false);
        }}
      />
    </section>
  );
}
